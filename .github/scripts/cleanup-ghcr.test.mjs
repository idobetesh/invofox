import assert from 'node:assert/strict';
import test from 'node:test';
import { candidates, cleanup, deployedImages } from './cleanup-ghcr.mjs';

const repo = 'ghcr.io/owner/worker';
const tag = (id) => String(id).padStart(40, '0');
const digest = (id) => 'sha256:' + String(id).padStart(64, '0');
const versions = Array.from({ length: 18 }, (_, i) => ({
  id: i + 1,
  name: digest(i + 1),
  created_at: new Date(Date.UTC(2026, 0, i + 1)).toISOString(),
  metadata: { container: { tags: [tag(i + 1)] } },
}));
const service = {
  spec: { template: { spec: { containers: [{ image: repo + ':' + tag(1) }] } } },
  status: { traffic: [{ revisionName: 'old' }, { revisionName: 'new' }] },
};
const revision = (name) => ({
  status: {
    imageDigest: 'cache.us-docker.pkg.dev/' + repo + '@' + digest(name === 'old' ? 2 : 18),
  },
});

test('protects the template and both traffic revisions, including cache-prefixed digests', () => {
  assert.deepEqual(deployedImages(service, revision, repo), [tag(1), digest(2), digest(18)]);
});
test('preserves latest, other named versions, untagged manifests and the newest 12 builds', () => {
  const items = structuredClone(versions);
  items[2].metadata.container.tags.push('latest');
  items[3].metadata.container.tags.push('release');
  items[4].metadata.container.tags = [];
  assert.deepEqual(
    candidates(items, [tag(1), digest(2)]).map((v) => v.id),
    [6]
  );
});
test('refuses incomplete deployment information or missing versions', () => {
  assert.throws(
    () => deployedImages({ ...service, status: { traffic: [] } }, revision, repo),
    /traffic/
  );
  assert.throws(() => deployedImages(service, revision, 'ghcr.io/owner/another'), /Unrecognized/);
  assert.throws(() => candidates(versions, [digest(42)]), /absent/);
  assert.throws(() => candidates(versions, []), /Missing/);
  assert.deepEqual(candidates(versions.slice(0, 12), [tag(1)]), []);
});

function fakeRun({ retag = false, fail = false } = {}) {
  const deleted = [];
  function run(cmd, ...args) {
    if (cmd === 'gcloud')
      return JSON.stringify(args[1] === 'services' ? service : revision(args[3]));
    assert.equal(cmd, 'gh');
    const endpoint = args.at(-1);
    assert.ok(endpoint.startsWith('/users/owner/packages/container/worker/versions'));
    if (args.includes('--paginate')) {
      assert.ok(args.includes('--slurp'));
      return JSON.stringify([versions.slice(0, 8), versions.slice(8)]);
    }
    const id = Number(endpoint.split('/').at(-1));
    if (args.includes('DELETE')) {
      if (fail) throw Error('denied');
      deleted.push(id);
      return '';
    }
    const current = structuredClone(versions[id - 1]);
    if (retag) current.metadata.container.tags.push('latest');
    return JSON.stringify(current);
  }
  return { run, deleted };
}
const options = { owner: 'owner', service: 'worker' };
test('defaults to a read-only preview across pages', () => {
  const api = fakeRun();
  assert.match(cleanup(options, api.run), /4 would be deleted/);
  assert.deepEqual(api.deleted, []);
});
test('deletes only eligible version IDs on explicit apply', () => {
  const api = fakeRun();
  cleanup({ ...options, apply: true }, api.run);
  assert.deepEqual(api.deleted, [6, 5, 4, 3]);
});
test('aborts on a new tag or a failed delete', () => {
  for (const flags of [{ retag: true }, { fail: true }]) {
    const api = fakeRun(flags);
    assert.throws(() => cleanup({ ...options, apply: true }, api.run), /changed|denied/);
    assert.deepEqual(api.deleted, []);
  }
});

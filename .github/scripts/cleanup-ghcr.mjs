import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const sha = /^[a-f0-9]{40}$/;
const digest = /^sha256:[a-f0-9]{64}$/;
const tags = (version) => version.metadata.container.tags;

export function deployedImages(service, revision, repository) {
  const traffic = service.status.traffic;
  if (!traffic?.length) throw new Error('No Cloud Run traffic information');
  const images = [service.spec.template.spec.containers[0].image];
  const names = new Set(
    traffic.map(
      (t) => t.revisionName || (t.latestRevision && service.status.latestReadyRevisionName)
    )
  );
  for (const name of names) {
    if (!name) throw new Error('Missing active revision name');
    const rev = revision(name);
    images.push(rev.status?.imageDigest || rev.spec.containers[0].image);
  }
  return images.map((image) => {
    // Cloud Run may prefix the upstream GHCR path with its cache registry.
    const ref = image.replace(/^cache\.us-docker\.pkg\.dev\//, '');
    const value = ref.slice(repository.length + 1);
    if (ref.startsWith(repository + '@') && digest.test(value)) return value;
    if (ref.startsWith(repository + ':') && sha.test(value)) return value;
    throw new Error('Unrecognized deployment reference: ' + image);
  });
}

export function candidates(versions, protectedRefs) {
  if (!protectedRefs.length || !versions.length)
    throw new Error('Missing production or package data');
  for (const ref of protectedRefs) {
    if (!versions.some((v) => v.name === ref || tags(v).includes(ref))) {
      throw new Error('Production reference absent from GHCR: ' + ref);
    }
  }
  // A GHCR deletion removes the entire version, including every tag on it.
  // Only prune this deployment workflow's commit builds. Preserve custom tags,
  // latest, and untagged manifests that may belong to multi-platform images.
  return versions
    .filter((v) => tags(v).some((tag) => sha.test(tag)))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(12)
    .filter(
      (v) =>
        tags(v).every((tag) => sha.test(tag) && !protectedRefs.includes(tag)) &&
        !protectedRefs.includes(v.name)
    );
}

function command(cmd, ...args) {
  return execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
}

export function cleanup({ owner, service, apply = false }, run = command) {
  if (!['webhook-handler', 'worker'].includes(service) || !owner)
    throw new Error('Invalid package');
  const describe = (kind, name) =>
    JSON.parse(
      run(
        'gcloud',
        'run',
        kind,
        'describe',
        name,
        '--project=papertrail-invoice',
        '--region=us-central1',
        '--format=json'
      )
    );
  const refs = deployedImages(
    describe('services', service),
    (name) => describe('revisions', name),
    'ghcr.io/' + owner.toLowerCase() + '/' + service
  );
  const path = '/users/' + owner + '/packages/container/' + service + '/versions';
  const versions = JSON.parse(
    run('gh', 'api', '--paginate', '--slurp', path + '?per_page=100')
  ).flat();
  const plan = candidates(versions, refs);
  for (const v of plan) {
    console.log(apply ? 'Deleting' : 'Would delete', service, v.id, tags(v));
    if (!apply) continue;
    const endpoint = path + '/' + v.id;
    const current = JSON.parse(run('gh', 'api', endpoint));
    if (current.name !== v.name || JSON.stringify(tags(current)) !== JSON.stringify(tags(v))) {
      throw new Error('Version changed during cleanup: ' + v.id);
    }
    run('gh', 'api', '--method', 'DELETE', endpoint);
  }
  return (
    service +
    ': ' +
    versions.length +
    ' versions, ' +
    plan.length +
    (apply ? ' deleted' : ' would be deleted')
  );
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const summary = cleanup({
    owner: process.env.GITHUB_REPOSITORY_OWNER,
    service: process.env.SERVICE,
    apply: process.env.APPLY === 'true',
  });
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
}

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

function read(cmd, ...args) {
  return JSON.parse(
    execFileSync(cmd, args, {
      encoding: 'utf8',
      timeout: 30000,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  );
}
async function health(url) {
  if (!/^https:\/\/[a-z0-9.-]+\.run\.app$/.test(url)) throw Error('Unexpected service URL');
  const response = await fetch(url + '/health', {
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error('Health check unavailable');
  return response.json();
}

export async function check([project, region, owner, sha], service, run = read, probe = health) {
  if (
    ![project, region, owner].every(
      (x) => typeof x === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9-]*$/.test(x)
    ) ||
    !/^[a-f0-9]{40}$/.test(sha) ||
    !['worker', 'webhook-handler'].includes(service)
  )
    throw Error('Expected project, region, owner and full commit SHA');
  const repository = 'ghcr.io/' + owner.toLowerCase() + '/' + service;
  const report = {
    service,
    ready: null,
    template: null,
    traffic: [],
    digest: null,
    health: null,
    errors: null,
    unverified: [],
  };
  const describe = (kind, name, fields) =>
    run(
      'gcloud',
      'run',
      kind,
      'describe',
      name,
      '--project=' + project,
      '--region=' + region,
      '--format=json(' + fields + ')'
    );
  let expected;
  try {
    const versions = run(
      'gh',
      'api',
      '--paginate',
      '--slurp',
      '/users/' + owner + '/packages/container/' + service + '/versions?per_page=100'
    ).flat();
    const image = versions.find((v) => v.metadata.container.tags.includes(sha));
    if (!image) report.digest = false;
    else if (/^sha256:[a-f0-9]{64}$/.test(image.name)) expected = image.name;
    else throw Error();
  } catch {
    report.unverified.push('GHCR');
  }
  try {
    const svc = describe(
      'services',
      service,
      'spec.template.spec.containers[0].image,status.traffic,status.url,status.conditions,status.latestReadyRevisionName'
    );
    report.ready = svc.status.conditions.find((c) => c.type === 'Ready')?.status === 'True';
    report.template = svc.spec.template.spec.containers[0].image === repository + ':' + sha;
    try {
      const data = await probe(svc.status.url);
      report.version = /^[a-f0-9]{40}$/.test(data.version) ? data.version : 'unknown';
      report.health = data.status === 'healthy' && data.version === sha;
    } catch {
      report.unverified.push('health');
    }
    for (const route of svc.status.traffic) {
      if (!(route.percent > 0)) continue;
      const name =
        route.revisionName || (route.latestRevision && svc.status.latestReadyRevisionName);
      if (!name || !name.startsWith(service + '-')) throw Error();
      const row = { revision: name, percent: route.percent };
      report.traffic.push(row);
      try {
        const revision = describe('revisions', name, 'status.imageDigest,spec.containers[0].image');
        const ref = revision.status?.imageDigest || revision.spec.containers[0].image;
        const digest = ref.split('@').at(-1);
        if (!/^sha256:[a-f0-9]{64}$/.test(digest)) throw Error();
        row.digest = digest;
      } catch {
        report.unverified.push('revision ' + name);
      }
    }
    if (report.traffic.reduce((sum, r) => sum + r.percent, 0) !== 100)
      report.unverified.push('traffic');
    else if (expected && report.traffic.every((r) => r.digest))
      report.digest = report.traffic.every((r) => r.digest === expected);
  } catch {
    report.unverified.push('Cloud Run');
  }
  try {
    const logs = run(
      'gcloud',
      'logging',
      'read',
      'resource.type="cloud_run_revision" AND resource.labels.service_name="' +
        service +
        '" AND resource.labels.location="' +
        region +
        '" AND severity>=ERROR',
      '--project=' + project,
      '--freshness=5m',
      '--limit=20',
      '--format=json(timestamp,resource.labels.revision_name)'
    );
    report.errors = logs.length;
  } catch {
    report.unverified.push('logs');
  }
  report.ok =
    report.ready === true &&
    report.template === true &&
    report.digest === true &&
    report.health === true &&
    report.errors === 0 &&
    !report.unverified.length;
  return report;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const service of ['webhook-handler', 'worker']) {
    const report = await check(process.argv.slice(2), service);
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
  }
}

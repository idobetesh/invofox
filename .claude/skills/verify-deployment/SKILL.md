---
name: verify-deployment
description: Verify a specific Invofox release or the latest deployment against GitHub Actions, both Cloud Run services, GHCR image digests, health endpoints and recent errors. Use after a merge or to check which commit is live. Read-only.
---

# Verify an Invofox deployment

Read `infra/AGENTS.md` and the infrastructure topic guide. Confirm the repository,
project and region against `.github/workflows/deploy.yml`. Never dispatch workflows,
change traffic, deploy, restart services, grant permissions or run rollback commands.

1. Establish the expected full commit SHA from the requested merge or release.
   For the latest deployment, inspect Deploy runs on master and their conclusions.
   Distinguish a newer pending or failed run from the last successful deploy.
   Some commits (including admin-only changes) do not match deploy paths.
   Check the deployment jobs and Playwright smoke test for the chosen run.
2. Run the helper from the repository root with the verified target. It uses
   local gcloud and gh read access, GET /health and a bounded five-minute log
   query. It prints a summary for both services. It never invokes a deploy.
   Use the actual repository owner, not a fork.

```sh
gh run list --workflow deploy.yml --branch master --limit 10 --json databaseId,headSha,status,conclusion,createdAt
node .claude/skills/verify-deployment/scripts/verify.mjs papertrail-invoice us-central1 idobetesh FULL_COMMIT_SHA
```

3. Compare the template, Ready condition, actual traffic and serving revision
   digests against the expected GHCR tag. Inspect split traffic explicitly.
   A ready but unserved revision is not evidence of a completed rollout.
   The helper checks up to 20 recent error entries per service. For older
   releases query the release window separately, filtering by revision.
4. If the token lacks package read scope, inspect the public GitHub package
   version for the exact SHA and compare its full digest. If health requires
   authentication, use existing authorized read access or mark it unverified.
   Do not loosen IAM. A healthy response is a version and liveness check only.
5. Return expected SHA and Actions run, then one row per service with traffic,
   digest match, health version, recent errors and missing evidence. Distinguish
   mismatch, incomplete rollout and unavailable checks. Report any failed
   checks even if the workflow succeeded. Recommend the next read-only check.

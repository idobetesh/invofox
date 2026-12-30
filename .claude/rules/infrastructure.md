---
paths:
  - "infra/**"
  - ".github/workflows/**"
  - ".github/scripts/**"
  - "services/*/Dockerfile"
  - "tools/migrations/**"
  - "Makefile"
---
# Rollout and live operations

- Check `.github/workflows/deploy.yml` before predicting deployment impact.
  Pushes to master touching services, shared, infra, root package manifests or
  `.github/` can rebuild both images and deploy to Cloud Run. Admin-only changes
  are outside those filters. Manual dispatch bypasses them.
- GHCR cleanup runs weekly. Manual runs default to preview. Preserve the newest
  12 commit builds per service, latest, named releases, untagged manifests and
  active Cloud Run tags and digests. Stop if production references cannot be resolved.
  Test with `node --test .github/scripts/cleanup-ghcr.test.mjs` before a live preview.
- For migrations, document the purpose, scope, verification and rollback in
  `tools/migrations/MIGRATIONS.md`. Make writes idempotent, preview counts and
  confirm the target before execution. `make migrate NAME=<basename>` runs the
  script without the .ts extension in NAME. It is not a universal dry run.
- For Terraform read `infra/AGENTS.md`. Verify production changes with read-only
  checks. Avoid including credentials, signed URLs or raw customer records in output.

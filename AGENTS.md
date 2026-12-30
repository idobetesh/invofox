# Working on Invofox

Invofox is a Telegram invoicing bot. The webhook handler enqueues Cloud Tasks.
The worker processes uploads, issues documents and builds reports. Both run on
Cloud Run. The admin console runs locally and can access production data.
See [README.md](README.md) and [docs/architecture.md](docs/architecture.md) for background.

## Find the relevant instructions

Paths below are relative to the repository root. Before changing an area, read
its guide even when you started at the root. For cross-service changes, follow
both sides of the contract.

| Area | Guide |
| --- | --- |
| Telegram updates and task dispatch | [Webhook handler](services/webhook-handler/AGENTS.md) |
| OCR, invoice generation and reports | [Worker](services/worker/AGENTS.md) |
| Operator UI and admin API | [Admin](tools/admin/AGENTS.md) |
| Terraform and production resources | [Infrastructure](infra/AGENTS.md) |

Read every matching topic guide before editing. These rules apply to both tools.

| When changing | Guide |
| --- | --- |
| Authentication, business access, secrets or sensitive data | [Security](.claude/rules/security.md) |
| Telegram updates, callbacks, keyboards or conversation state | [Telegram](.claude/rules/telegram.md) |
| Task dispatch, retries, concurrent writes or external side effects | [Idempotency](.claude/rules/idempotency.md) |
| Firestore queries or data | [Firestore](.claude/rules/firestore.md) |
| Payments and receipts | [Payments](.claude/rules/payments.md) |
| Deployments or migrations | [Infrastructure](.claude/rules/infrastructure.md) |
| Tests and CI | [Testing](.claude/rules/testing.md) |

## Development

- Use the Node version in `.nvmrc` (24), strict TypeScript and the existing CommonJS package conventions.
- Each package owns its dependencies and lockfile. For a clean CI-style install run
  `npm ci` at the root and separately in `services/webhook-handler`, `services/worker`
  and `tools/admin`. Install `tools/migrations` separately if needed.
- Use the services' `env.example` files and the admin's `.env.example` as templates.
  Keep secrets in local environment files or Secret Manager. Do not commit credentials,
  Terraform state, customer documents or local AI settings.
- Keep task payloads and shared types in `shared/`. Import collection names from
  `shared/collections.ts`. Use the existing Pino logger in the services. Avoid logging
  invoice contents, access tokens or full customer records.
- Run local lint, builds and mocked tests as needed. Add a regression test for each bug fix.
  From the root, `npm run lint` covers the services and admin, `npm run build` builds
  the two services, and `make test` runs unit and integration tests. Worker flow tests
  and admin type checking are separate. See the testing guide for exact commands.

## Delivery and production

- Check the current branch, status and staged diff. Preserve unrelated local edits.
  Work on a topic branch and use a PR. Never push directly to `master`.
- Follow `.husky/commit-msg` with a prefix such as `fix:`, `feat:` or `docs:`.
  Verify the final file list and report checks run, failures and any untested behavior.
- Leave merging to the user unless explicitly authorized. Review the deploy path
  filters before merging, including for Markdown under `services/` or `infra/`.
- Obtain explicit authorization before live writes, deployments, Terraform apply or
  destroy, data migrations, offboarding or registry deletions. Preview the scope first.
  Prefer read-only checks with aggregate results when investigating production.

## Production safeguards

- Treat local admin actions, SDK scripts, API calls, CI triggers and CLI commands
  alike. Confirm the actual account, project and business before any live change.
  If the target is unclear, stay read-only. Never assume a local command uses an emulator.
- Show the plan or dry run, affected resources or counts, expected impact and
  recovery options. If no preview exists, explain the scope and uncertainty.
  Proceed only with explicit user authorization covering that action and target.
  Reuse existing approval within scope. Stop if the scope expands.
- Never work around an approval prompt via another tool or wrapper. After an
  approved write, verify the result read-only and report partial failures.
- Keep `.claude/settings.json` and `.codex/rules/production.rules` aligned when adding
  operational commands. Leave personal settings local. Review these prompt rules
  in a fresh trusted session. They match common command forms only. Flags before
  a subcommand, scripts, API calls and other tools can fall outside the patterns.
  Use read-only credentials by default where available.

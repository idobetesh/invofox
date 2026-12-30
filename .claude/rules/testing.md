---
paths:
  - "**/tests/**"
  - "**/*.test.ts"
  - "**/jest.config*.js"
  - "**/package.json"
  - ".github/workflows/ci.yml"
  - ".github/scripts/*.test.mjs"
  - "Makefile"
---
# Choosing tests

Start with the smallest test that reproduces the behavior. Exercise the real
service and mock external boundaries. Assert both expected writes and forbidden
side effects. Keep Telegram, LLM, Google APIs and Cloud Storage calls mocked.

| Working directory | Command | Coverage |
| --- | --- | --- |
| Root | `make test` | Service unit and integration suites plus admin unit tests |
| Root | `npm run lint` and `npm run build` | Lint all three apps, compile both services |
| Each affected app | `npx tsc --noEmit` | Package type checking |
| `services/worker` | `npm run test:flow` | Worker flows, separate from make test |
| `services/worker` | `npm run test:all` | Unit, integration and flow suites |
| `services/webhook-handler` | `npm test` | Unit and integration suites |
| `tools/admin` | `npm test -- --ci --runInBand` | Serial admin suite |

For a focused run, append `--runTestsByPath` and a package-relative test file to
the appropriate Jest command, e.g. from the worker run
`npm run test:flow -- --runTestsByPath tests/flow/duplicate-decision.flow.test.ts`.
Check `.github/workflows/ci.yml` for PR coverage. Service CI uses `test:ci`,
which does not replace explicit flow and integration runs.

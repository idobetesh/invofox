---
paths:
  - "services/*/src/**/*.ts"
  - "shared/**/*.ts"
  - "tools/admin/server.ts"
  - "tools/admin/src/**/*.ts"
  - "tools/admin/public/**"
  - "tools/migrations/**/*.ts"
  - "infra/terraform/**/*.tf"
  - ".github/workflows/**"
---
# Access and sensitive data

- Validate the Telegram webhook secret path before dispatch. Preserve chat approval
  and check the acting user's access to the selected business before reading or
  changing its data. Treat callback fields, filenames and browser input as untrusted.
- Resolve documents and Storage objects within the authorized business. Check
  ownership even for direct ID lookups. Test two businesses with the same invoice
  number and a valid ID belonging to the other business. Assert no data leaks or writes.
- Keep the admin listener on loopback and API routes behind `requireAuth`. Enforce
  permissions and validation on the server, including downloads and previews.
- Preserve Cloud Tasks OIDC audience and invoker restrictions. Verify caller identity
  through the configured auth boundary. Queue headers alone do not prove identity.
  Scope new IAM grants to the required principal and resource.
- Keep secrets out of logs, fixtures and errors. Telegram URLs may contain bot tokens
  or the webhook secret. Redact signed URLs, raw request bodies and invoice contents.
  Test denied requests and verify that no task or external side effect follows.

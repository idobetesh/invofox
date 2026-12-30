---
paths:
  - "shared/{collections,processing.types,invoice.types}.ts"
  - "services/worker/src/{models,services}/**/*.ts"
  - "services/webhook-handler/src/services/**/*.ts"
  - "tools/admin/src/{services,offboarding}/**/*.ts"
  - "tools/migrations/**/*.ts"
  - "infra/terraform/*.tf"
---
# Firestore changes

- Use the document's actual customer field. Uploaded jobs use `telegramChatId`,
  generated documents use `chatId`. Scope reads and writes by business. Invoice
  numbers alone may repeat across businesses.
- Prefer indexed filters and bounded reads over fetching whole collections.
  Check how missing fields, sort order and limits affect legacy documents.
  Document any new composite index, its collection scope and field order.
  Wait for READY before relying on it. Surface query failures separately from no matches.
- Read current state inside transactions before writes. Keep network calls, file
  operations and notifications outside transaction callbacks, which may run again.
- The discarded-message marker uses the job ID as key and stores only `expiresAt`.
  Check expiry during job claims because Firestore TTL removal is asynchronous.
  Test just before, at and after expiry. Never put invoice details in a marker.

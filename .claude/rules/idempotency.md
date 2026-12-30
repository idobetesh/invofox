---
paths:
  - "services/webhook-handler/src/**/*.ts"
  - "services/worker/src/controllers/**/*.ts"
  - "services/worker/src/services/**/*.ts"
  - "services/worker/src/models/**/*.ts"
  - "shared/{task,processing,invoice}.types.ts"
  - "shared/collections.ts"
  - "tools/admin/src/services/**/*.ts"
  - "services/worker/tests/{integration,flow}/**"
  - "infra/terraform/**/*.tf"
---
# Retries and concurrent writes

- Identify the logical operation and its stable key before adding a write.
  An upload replay uses the same chat and message IDs. A second upload of the
  same document has a new message ID and needs business duplicate detection.
  Two taps can have different callback query IDs for the same decision.
- Preserve deterministic task names where used. Treat ALREADY_EXISTS as a
  successful enqueue replay. Propagate other enqueue failures. Workers must
  still tolerate repeated delivery after the task has started.
- Claim work atomically. Recheck ownership, state and expiry inside the
  transaction. Keep external calls outside it. Distinguish active work from
  stale claims and prevent a late worker from overwriting newer results.
- Reuse reserved document numbers on retry. For Storage uploads, Sheets appends
  and Telegram sends, identify what proves completion. If a response is lost,
  check the destination before repeating the write. Surface uncertain outcomes
  when the destination cannot be checked reliably.
- Preserve the 24-hour discard marker and its expiry check. Follow the Firestore
  guide for marker contents and the payment guide for receipt transactions.
- Test simultaneous claims, replay after success and failure after an external
  write but before its checkpoint. Assert final records and external call counts.
  Include a distinct legitimate operation to catch overly broad deduplication.

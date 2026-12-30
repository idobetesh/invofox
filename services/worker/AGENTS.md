# Invoice worker

## Uploaded expenses

- Start with `src/controllers/process.controller.ts` and `src/services/invoice.service.ts`.
  Preserve chat approval before processing, transactional job claims and retry handling.
  A repeated task for one message and a second upload of the same invoice are different cases.
- Follow `src/services/llms/index.ts` for provider selection. Check both single and
  multi-page extraction when changing prompts, parsing or retries. The presence of a
  provider module does not mean that fallback is enabled.
- Duplicate lookup considers the newest 300 same-amount jobs in the chat over a
  rolling 12 months by upload time. Preserve the vendor, invoice number and date
  checks and the exclusions for historical discards. A match waits for a user decision.
- Keep both appends to Sheets once and records the decision. Delete new must verify
  file removal before atomically deleting the job and writing the 24-hour retry marker.
  Never remove the original. Keep failed deletions retryable.
- Storage, Sheets and Firestore cannot share a transaction. Test partial failures,
  including a successful Sheets append whose response was lost, before changing retries
  or compensating cleanup.

## Issued documents and reports

- Follow `src/services/document-generator/` for numbering, sessions and PDF generation.
  Check the admin path and shared templates when changing document or payment semantics.
- Reports read generated documents and uploaded expenses differently. Verify the date
  field used for filtering, currency groups and linked receipts before changing totals.
- Keep the Playwright lockfile version and Dockerfile build argument aligned. Run
  `bash .github/scripts/check-playwright-version-sync.sh` from the root after image changes.
- Run `npm run test:all` and `npx tsc --noEmit` here. Include the affected flow tests
  when changing callbacks, state transitions or external writes.

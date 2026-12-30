# Processing lifecycle

## Telegram uploads

Follow `services/webhook-handler/src/services/tasks.service.ts` and the worker's
`src/services/invoice.service.ts` and `src/services/firestore.service.ts`.

- Look up invoice_jobs/<chatId>_<messageId>. If absent, check for a discarded
  message marker with the same ID and compare expiresAt. An expired or already
  removed marker cannot rule out a prior discard. Check approved_chats/<chatId>
  for active status and look for the actual approval state at processing time.
- Look for invoice-<chatId>-<messageId> on the invoice-processing queue and
  callback-<callbackQueryId> for button actions. Use describe or list metadata
  only. Successfully completed tasks disappear. ALREADY_EXISTS can mean a replay.
- In Cloud Logging restrict to cloud_run_revision, webhook-handler and worker,
  the target project and a short time window. Match structured jobId or message
  and chat fields where present. Start with timestamps, revision, severity,
  attempt and status. Widen only when necessary. Do not print request bodies.
- Compare lastStep, status, attempts, updatedAt and sanitized lastError. A
  rejected step means non-invoice handling. A pending_decision may be waiting
  for input. Check duplicateOfJobId and decisionAction. A pending_retry is
  retryable and a failed job is terminal. Processing older than ten minutes
  may be reclaimable. Confirm execution before calling it stuck.
- Check driveFileId using Storage metadata and match driveLink to Invoices
  column J in business_config/chat_<chatId>.business.sheetId. Check for a
  rollback after an append error. A processed job can precede a failed Telegram
  reply. Verify notification logs separately. Look up the actual LLM provider
  in worker src/services/llms/index.ts before interpreting old admin alerts.

## Issued invoices and payments

Use generated_invoices, generated_receipts or generated_invoice_receipts.
Filter by chatId and invoiceNumber and verify documentType. Check generatedBy
to distinguish admin from bot creation. Follow relatedReceiptIds and the
single or multiple related invoice IDs in the same business. Compare currency,
amount, paidAmount and remainingBalance without treating zero as missing.

Verify storagePath metadata and storageUrl independently of financial state.
For worker Sheet exports, match the Generated Invoices number, type and PDF
link. Admin-generated receipts can update balances before PDF upload and may
have no Sheet export. A missing PDF does not establish that payment failed.
Never recommend issuing another receipt before reconciling the linked records.

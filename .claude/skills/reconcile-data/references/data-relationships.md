# Data relationships

Resolve collection constants in `shared/collections.ts` and check current field
names in the worker models. Use half-open timestamp ranges. For related data
outside the window, follow the specific references before declaring a mismatch.

## Uploaded expenses

- Filter invoice_jobs by numeric telegramChatId and createdAt (upload time).
  The document ID combines chat and Telegram message IDs with an underscore.
  The business_config document chat_<chatId> contains business.sheetId.
- A processed upload normally has driveFileId (object name in the project's
  invoices bucket) and driveLink. Match driveLink against Invoices column J.
  Treat sheetRowId as a hint because rows move. Verify headers before counting.
  A missing row number alone does not establish a missing row. Compare amount
  and currency in C and D. Distinguish repeated links from similar invoices.
- Exclude rejected non-invoices from expected outputs. A pending_decision waits
  for a user and normally has no row yet. Inspect decisionAction for interrupted
  deletion. Flag processing jobs older than the worker's ten-minute stale
  threshold for investigation. Pending retries and failed jobs need separate counts.
- A processed duplicate with duplicateOfJobId, no sheetRowId and no duplicateKept
  is a legacy discard candidate. Set legacyDiscard only after confirming the
  missing copy, surviving original and lack of a matching row. Otherwise mark
  it unresolved. Expiring discarded_invoice_messages markers have no invoice data.

## Generated documents

- Filter generated_invoices, generated_receipts and generated_invoice_receipts
  by chatId and generatedAt. Use storagePath and storageUrl in the generated
  invoices bucket. Check the issuing path before expecting a Sheet row. Admin
  generation can be Firestore and Storage only. For worker exports match
  Generated Invoices columns A (number), B (type) and K (PDF link) within
  the correct business. Currency is L in newer sheets.
- Use amount, paidAmount, remainingBalance and paymentStatus. Preserve zero.
  Compare in the currency's minor units. Mark missing historical fields unknown.
  Check relatedReceiptIds against relatedInvoiceId and relatedInvoiceIds.
  A multi-invoice receipt has one total. Never assign the full amount to each
  invoice or count it again as revenue. Flag currency or business mismatches.
- Treat an object as an orphan candidate only after checking all relevant
  collections and periods, active jobs and legacy paths. Exclude logos, exports
  and unrelated assets. A partial listing, 403 or inaccessible Sheet is unknown.
  A metadata 404 establishes absence only for that exact live object.

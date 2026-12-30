---
paths:
  - "tools/admin/src/{controllers,services}/**/*{invoice,receipt}*.ts"
  - "tools/admin/public/{document-generator.html,js/*.js}"
  - "services/worker/src/services/{document-generator,report}/**/*.ts"
  - "services/worker/src/controllers/{invoice,report}.controller.ts"
  - "shared/{invoice.types.ts,templates/**/*.ts}"
---
# Payment correctness

- Zero is a valid outstanding balance. Preserve it when reading records. For older
  admin invoices use `outstandingBalance` in `tools/admin/src/services/invoice-balance.ts`.
- Use the invoice currency consistently in validation, storage, previews, receipts
  and PDFs. Preserve the existing ILS fallback for missing legacy currency.
  Group totals by currency and avoid counting linked receipts as extra revenue.
- Reject duplicate invoice numbers, mismatched customers, mixed currencies,
  fully paid invoices and overpayments. Check the business as well as the customer.
  Re-read payment state in the transaction before recording receipts and balances.
- Test partial and full payments, zero balances, foreign currency and a concurrent
  update. Verify rejected operations leave balances and receipt records unchanged.
  For PDF failures after a financial write, reconcile the existing record before retrying.

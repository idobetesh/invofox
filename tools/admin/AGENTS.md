# Admin console

- This is a separate local application. Keep `server.ts` bound to loopback and
  preserve API authentication. Local execution can still read and write production.
- Trace changes from `public/` through `src/routes/`, `src/controllers/` and
  `src/services/`. Validate on the server even if the UI constrains the input.
  Keep browser previews, stored records and generated PDFs consistent.
- For financial changes, read the root payment rules. Check both single and
  multi-invoice paths in `src/services/receipt.service.ts`. Use the in-memory fixtures in
  `tests/unit/generated-document-storage.test.ts` to assert writes and rejected requests.
- Before offboarding, preview the exact business or user and review Firestore and
  Storage results. A failed scan can look empty. Verify access before trusting counts.
  Do not send live broadcasts or run deletion endpoints during tests.
- Install worker dependencies too. Admin imports worker report code and shared types.
  Run `npm run lint`, `npm test -- --ci --runInBand` and `npx tsc --noEmit` here.
  Supertest and streaming ZIP tests need a local listener and serial execution.

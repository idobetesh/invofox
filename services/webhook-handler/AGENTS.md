# Telegram webhook handler

- Trace the update through `src/controllers/`, `src/handlers/` and
  `src/services/tasks.service.ts`. Keep OCR, PDF generation and report work in the worker.
- Preserve Telegram request validation and chat approval checks. Test rejected updates
  as well as successful dispatch. Keep Hebrew message formatting and callback payloads
  compatible with buttons already sent to users.
- Invoice task names use chat and message IDs. Callback tasks use the callback query ID.
  Treat Cloud Tasks ALREADY_EXISTS as a successful replay. Propagate other enqueue errors.
  Preserve the worker URL as the OIDC audience.
- For payload changes, update the shared types and worker endpoint together. Exercise
  old and new payloads because deployed revisions and queued tasks can overlap.
- Run `npm test` and `npx tsc --noEmit` here. Mock Cloud Tasks and Telegram. The
  root `make dev-webhook` sets SKIP_CLOUD_TASKS, but the enqueue function calls
  the real client. Verify the execution path before using live credentials.

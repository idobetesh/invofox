---
paths:
  - "services/webhook-handler/src/**/*.ts"
  - "services/worker/src/controllers/**/*.ts"
  - "services/worker/src/services/telegram*.ts"
  - "services/worker/src/services/i18n/**"
  - "services/worker/src/services/{document-generator,report,onboarding}/**"
  - "shared/{telegram,task,report,invoice,processing}.types.ts"
  - "services/worker/tests/flow/**"
---
# Telegram conversations

- Trace updates from webhook checkers and extractors through task payloads to
  worker controllers. Distinguish the acting user, chat, original upload message
  and bot reply. Group chats can have several users in separate conversations.
- Change keyboard builders and callback parsers together. Preserve old buttons
  and queued payloads or give a safe restart response. Keep callback data within
  64 UTF-8 bytes. Use stable action IDs and keep sensitive data out of buttons.
- Validate the actor, session, expiry and expected step before a transition.
  Account for missing messages, stale buttons and repeated taps. Acknowledge
  callback queries promptly via the existing Telegram service. A failed
  acknowledgement must never cause a second document to be issued.
- Use worker `src/services/i18n/languages.ts` for translated prompts. Preserve
  Hebrew layout and escape dynamic values for the selected parse mode.
  Keep labels in sync with simulator button selections.
- Exercise the conversation in worker flow tests, including cancellation or
  expiry and a stale callback. For routing changes test webhook extraction too.
  Mock Telegram calls and assert both visible replies and persisted state.

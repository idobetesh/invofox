---
name: add-feature-flag
description: Add an Invofox feature flag or gate a new or existing behavior behind a configurable rollout. Use for implementation, targeting, tests and admin configuration. Skip routine toggles of existing flags.
---

# Add an Invofox feature flag

Work from the repo root. Read the affected area's AGENTS.md, the Firestore and
testing guides, and any relevant payment rules. Separate the code change from
creating or enabling a flag in a live project.

## Define the behavior

- Identify the entry points, the existing behavior to preserve, the new behavior
  and the rollout unit (chat, user or global). Ask if these choices materially
  change the requested behavior and cannot be inferred.
- Search for the proposed key and adjacent gates with `rg 'getValue\(|evaluateAll\(|_FLAG\b' services shared`.
  Reuse an existing flag only if its lifecycle and audience match. Check archived
  keys too before creating a record. Keys use lowercase ASCII letters, digits and
  hyphens, up to 60 characters. Supply a meaningful description of at most 200.
- Prefer a boolean with a false code fallback for opt-in behavior. For a kill
  switch or an existing feature, choose the fallback deliberately. Document
  which path runs when the flag is disabled.

## Wire the gate

Use the existing singleton in the affected service's `src/services/feature-flags.ts`.
See `services/worker/src/controllers/invoice.controller.ts` and
`services/worker/src/services/document-generator/nl-document.service.ts` for a named key.
The admin UI is data-driven. A normal boolean flag needs no new endpoint, SDK,
environment variable, collection, or hardcoded UI entry.

Example inside a worker service with an existing logger and trusted chat ID:

```ts
import { featureFlags } from './feature-flags';

const RECEIPT_PREVIEW_FLAG = 'receipt-preview';

async function previewEnabled(chatId: number): Promise<boolean> {
  try {
    return (await featureFlags.getValue(RECEIPT_PREVIEW_FLAG, false, { chatId })) === true;
  } catch (err) {
    logger.warn({ err }, 'Flag lookup failed, using the existing receipt flow');
    return false;
  }
}
```

- Check permissions and approval independently. Gate the actual operation as well
  as buttons or commands. Trace existing Telegram callbacks, queued jobs and
  retries. Decide how in-flight work finishes if the flag changes. Avoid splitting
  one payment or document operation across two different evaluations.
- Read `shared/services/feature-flags.ts` and `shared/feature-flags.types.ts`.
  Missing, disabled, archived and unmet prerequisites return the caller fallback.
  A read can throw. Handle lookup failures separately from feature execution errors.
- Boolean targeting requires context. Explicit chat or user matches win, then
  a positive percentage uses a stable bucket (chat ID first, otherwise user ID).
  With no positive percentage, unmatched callers get the stored default.
  Pass only a user ID for a user-based percentage. Never pass empty context for
  a percentage rollout. Keep prerequisite chains acyclic.
- The current evaluator returns the configured default for enabled string, number
  and multivariate flags. Validate non-boolean values at runtime. Weighted variant
  selection is not implemented. The current admin editor is boolean-oriented and
  writes chat IDs and percentage, so check for other targets before editing.

## Verify locally

- Mock the service singleton before importing the consumer to avoid a live
  Firestore listener. Assert the key and context, old and new behavior, lookup
  rejection, and absence of gated side effects when off. Test direct callbacks
  when relevant. Keep unrelated flag mocks independent.
- Run the affected consumer tests and type check each changed package with
  `npx tsc --noEmit`. For evaluation or management changes, use these focused
  checks from the root and add cases for any new semantics.

```sh
(cd services/worker && npm run test:unit -- --runInBand --runTestsByPath tests/unit/feature-flags.service.test.ts)
(cd tools/admin && npm test -- --runInBand --runTestsByPath tests/unit/feature-flags.service.test.ts tests/unit/feature-flags.controller.test.ts)
```

## Hand off the rollout

Provide the proposed config, activation steps, rollback, test results and
whether anything changed in the target environment. Example for a chat pilot:

```json
{
  "key": "receipt-preview",
  "description": "Show a preview before issuing a receipt",
  "type": "boolean",
  "enabled": false,
  "defaultValue": false,
  "targets": { "chats": [-1001234567890], "percentage": 0 }
}
```

The ID above is illustrative. Confirm the environment, key and real audience
before any authorized write. By default leave this as a proposal. For an approved
creation, use the admin console (`tools/admin/public/flags.html`) or authenticated
`POST /api/feature-flags` to preserve the audit trail. Do not write Firestore directly.
Check the current record before retrying a create or toggle.

For this example, create disabled, configure the pilot, then enable only if
authorized. Verify one targeted and one untargeted chat. For full rollout set
percentage to 100 or clear targeting and set the stored default to true.
Disable to restore the false caller fallback. Verify the saved state and audit log.

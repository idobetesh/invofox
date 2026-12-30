---
name: reconcile-data
description: Audit Invofox records across Firestore, Cloud Storage and Sheets for missing files or rows, duplicate writes, stuck jobs and payment discrepancies. Use for a batch, customer or time window. Read-only.
---

# Reconcile Invofox data

Use this for a consistency check. For one failed upload, use investigate-invoice.
Keep the investigation read-only. Never repair, replay, delete, deploy, change
permissions or call an application helper that creates a tab or fixes headers.

1. Establish the environment, business scope and time window. Resolve relative
   dates in the requested time zone and record UTC boundaries. Ask for missing
   scope before an unbounded scan. Check the root Firestore and payment guides.
2. Read [data relationships](references/data-relationships.md) before querying.
   Use approved read access and project-qualified queries. Start with counts
   and a small page, project only needed fields and paginate with a stable
   cursor. Report truncation, missing indexes and permission failures separately.
   Never drop the customer filter to work around an index error.
3. Match records within each business. Paginate Storage metadata and read only
   the necessary Sheet columns. Avoid downloading invoice contents. Use the
   offline helper below for repeatable checks. Separately review receipt links,
   unreferenced objects and duplicate candidates as described in the reference.
4. Return the scope, snapshot time, population, checks performed, coverage gaps
   and counts by finding. Separate confirmed mismatches, expected exclusions
   and unverified items. Give a redacted example and a safe next check for
   each material issue. Recheck changing records before drawing conclusions.

## Local comparison

Pipe one normalized JSON object per record to the following command from the
repo root. The script reads stdin only and prints aggregate counts. Build the
stream in memory without raw invoice data, credentials, customer IDs or links.

```sh
node .claude/skills/reconcile-data/scripts/reconcile.mjs
```

Use `kind` equal to `upload`, `invoice`, `receipt` or `invoice_receipt`.
Upload rows take `status`, `lastStep`, `legacyDiscard` and `ageMinutes` since
the last update. For expected artifacts pass `file` as present, missing or
unknown and `sheetMatches` as a verified nonnegative count, null for unknown,
or "skip" for a confirmed non-Sheets flow. Omitted evidence stays unknown.
For invoices supply integer minor units `total`, `paid`, `remaining` in one
currency and optionally `paymentStatus`. The helper counts observations, so
several findings can belong to one record. It does not fetch or mutate data.

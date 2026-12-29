# Reconciliation

Status: workflow implemented and tested with synthetic statements. No real
provider statement was imported and no production reconciliation ran.

## 1. Principles

1. **Exact reference matching only.** A statement row is matched by
   `(provider, external_reference)` against:
   - `Payment.provider_transaction_id` for payments,
   - `Refund.provider_refund_id` for refunds,
   - `SellerPayout.provider_reference` for payouts.
   Amount proximity, phone numbers, names and free-text descriptions are never
   used to attach an unknown transaction to an order.
2. **Imported rows are immutable.** `ExternalTransaction` is append-only.
3. **Unknown money is quarantined, not guessed.** Unknown rows create
   discrepancies and, where possible, settlement holds.
4. **Resolution records an action; it does not edit financial history.**
5. **Dry-run is available** and writes no financial rows.

## 2. Batch model

`ReconciliationBatch` is unique per `(provider, batch_date)`.

Statuses: `OPEN`, `RUNNING`, `COMPLETED`, `FAILED`.

Counters: imported rows, matched items, discrepancies, external total rial.

A Celery task creates a daily batch for provider `sandbox` by default. In
production this must be replaced by the approved provider's statement import.

## 3. Import

### JSON

`POST /api/v1/admin/reconciliation-batches/{uuid}/import/`

```json
{
  "transactions": [
    {
      "external_reference": "sbxtxn_abc",
      "transaction_type": "PAYMENT",
      "amount_rial": 1000000,
      "currency": "IRR",
      "occurred_at": "2026-01-01T12:00:00Z",
      "description": "optional"
    }
  ]
}
```

### CSV

`POST /api/v1/admin/reconciliation-batches/{uuid}/import-csv/` with a multipart
file. Requirements:

- UTF-8 (BOM tolerated),
- headers: `external_reference`, `transaction_type`, `amount_rial`,
  `occurred_at` (additional columns ignored),
- `transaction_type` in `PAYMENT`, `REFUND`, `PAYOUT`,
- positive integer rial amount,
- ISO-8601 `occurred_at` (naive values are treated as UTC),
- maximum 5,000 rows and `MAX_RECONCILIATION_FILE_BYTES` (default 2 MiB).

Import behavior:

- Rows already known for the same provider/reference are skipped.
- Duplicate references inside one import create a discrepancy.
- The batch reopens if it was completed.
- Counters and totals are recomputed from imported rows.

## 4. Matching run

`POST /api/v1/admin/reconciliation-batches/{uuid}/run/`

For every external row, `_match_row` determines:

| Situation | Item status | Discrepancy |
| --- | --- | --- |
| Exact reference, same amount | `MATCHED` | none |
| Exact reference, different amount | `MISMATCH` | `AMOUNT_MISMATCH` / `PAYOUT_AMOUNT_MISMATCH` / `REFUND_MISMATCH` |
| No internal match, external payment | `UNMATCHED` | `MISSING_PAYMENT` (external payment with no internal payment) |
| No internal match, external refund | `UNMATCHED` | `REFUND_MISMATCH` |
| No internal match, external payout | `UNMATCHED` | `UNMATCHED_TRANSACTION` |

The run also checks the inverse direction:

- verified payments in the batch day with no external reference → `MISSING`
  item + `MISSING_PAYMENT` discrepancy;
- paid payouts in the batch day with no external reference → `MISSING` item +
  `PAYOUT_MISSING` discrepancy;
- completed refunds in the batch day with no external reference →
  `REFUND_MISMATCH`.

Matching is idempotent: existing items for the same external transaction are not
recreated.

## 5. Discrepancies and holds

`FinancialDiscrepancy` types:

- `MISSING_PAYMENT`, `DUPLICATE_PAYMENT`, `AMOUNT_MISMATCH`,
- `UNMATCHED_TRANSACTION`,
- `PAYOUT_MISSING`, `PAYOUT_AMOUNT_MISMATCH`,
- `REFUND_MISMATCH`.

When a discrepancy can be linked to an order/seller, an active
`SettlementHold` is created (`source_type="RECONCILIATION"`,
`source_id=<discrepancy id>`). The hold blocks settlement eligibility.

Status workflow:

```
OPEN -> INVESTIGATING -> WAITING_PROVIDER -> RESOLVED
OPEN -> RESOLVED / CONFIRMED_LOSS / CLOSED
INVESTIGATING -> RESOLVED / CONFIRMED_LOSS / CLOSED
WAITING_PROVIDER -> RESOLVED / CONFIRMED_LOSS / CLOSED
```

Rules:

- A note is required for every status change.
- Terminal states are `RESOLVED`, `CONFIRMED_LOSS`, `CLOSED`; they cannot be
  reopened.
- Terminal status releases the linked hold with an audited `HOLD_RELEASED`
  action.
- Every action is recorded in `DiscrepancyAction` (append-only).
- Admins are notified when a discrepancy is created.

Resolving a discrepancy does **not** post a journal entry, mutate a payment,
refund or payout. Any financial correction is a separate, audited operation.

## 6. Dry run

`POST /api/v1/admin/reconciliation-batches/dry-run/`

Input: provider + rows. Output: normalized matches and predicted discrepancies.
No batch, external row, item, discrepancy or hold is written. Use this before
importing an unfamiliar statement.

## 7. Daily operating procedure (future, once a real provider exists)

1. Obtain the provider/bank statement for the previous UTC day through the
   approved channel.
2. Create/open the batch for that provider and date.
3. Run a dry-run and inspect unexpected rows.
4. Import the statement.
5. Run matching.
6. Triage every discrepancy:
   - `MISSING_PAYMENT`: verify provider dashboard and internal payment event.
   - amount mismatch: do not "fix" by editing; investigate and record.
   - unknown payment: never auto-attach; contact provider/payer.
   - payout missing/mismatch: check bank confirmation before changing payout
     status.
7. Do not release a hold until the case is genuinely resolved or accepted as a
   confirmed loss with the required approval.
8. Finalize/freeze the batch and retain the statement file outside the repo
   according to the retention policy.

## 8. Failure handling

| Failure | Behavior |
| --- | --- |
| Invalid CSV encoding/header | 400 business error; no rows written |
| Oversized file/too many rows | Rejected before import |
| Duplicate row inside import | Discrepancy; no duplicate row inserted |
| Re-import known reference | Skipped; no duplicate |
| Batch already running | 409 conflict |
| Provider disabled | No real statement source; sandbox task only |
| Hold release without note | Rejected |

## 9. Security and retention

- Reconciliation endpoints are staff-only.
- Imported rows are immutable and contain provider references, amounts and
  timestamps. They must not include full card numbers or credentials.
- Statement files are not stored by the application; only the original file name
  and row summaries are retained. Store source files in an access-controlled
  archive if required.
- All status changes and hold releases are audited with actor and note.
- Discrepancy and action history must never be deleted.

## 10. Known limitations

- The daily Celery task assumes provider code `sandbox`; a real provider
  statement fetcher is not implemented.
- No automatic provider file download, SFTP, API polling or bank feed exists.
- No automatic journal correction; resolution is operational/manual by design.
- The matching algorithm intentionally does not use fuzzy matching. This is a
  safety decision, not an oversight.
- The current test suite validates reconciliation logic on SQLite; PostgreSQL
  concurrency for simultaneous imports/runs was not executed (see
  `testing.md`).

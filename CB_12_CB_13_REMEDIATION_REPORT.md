# CB-12 / CB-13 Remediation Report

Date: 2026-12-08

Baseline artifact: `CampusBook_Backend_Source.zip`

Baseline SHA-256:
`7E72A1BFB89761E4A9A059874F44681C56BE22F303BC0740634ED9E2FB97F603`

Scope: independent audit, remediation and re-audit of the delivered
Django/DRF backend, including CB-12 (restore receipt-recognized unit cost when a
still-reserved copy is released by a full refund) and the additional lifecycle,
refund, inventory and settlement defects confirmed while proving it.

No production system, production database, real payment/refund/payout/bank/SMS
provider or real secret was used. No commit or push was made. Applied
migrations and historical journal entries were not modified. Tests were not
weakened, skipped or deleted.

Verdict: **READY WITH CONDITIONS** for staging/sandbox evaluation. The backend
is **not** production-financial-ready until the PostgreSQL/concurrency suite,
provider certification, append-only database controls and the historical
reconciliation run below are executed and accepted (see sections 8-10).

## 1. Method and baseline

1. The delivered ZIP hash was verified against the supplied SHA-256 before any
   edit. The original source was preserved and a separate extracted copy was
   used for all work.
2. The baseline suite was `243 passed, 2 skipped` on SQLite. Both skips are
   PostgreSQL-only row-lock tests.
3. All 19 apps were audited across models, services, serializers, views,
   permissions, state machines, transactions, locks, constraints, migrations,
   idempotency, financial entries, inventory allocation and historical
   compatibility.
4. Every confirmed Critical/High/Medium defect was fixed with a regression test.
   Low-risk items are documented in section 9.
5. Corrections use new compensating journal entries only. No historical entry,
   applied migration or provider reference was edited.

## 2. Audit / fix / re-audit cycles

Five complete audit/fix/re-audit cycles were run. A sixth automated reviewer
could not start because the model quota was exhausted; the same scope was
re-audited manually from source and found no further Critical/High/Medium
defect.

| Cycle | Result |
| --- | --- |
| 1 - initial independent audit and CB-12 remediation | Confirmed CB-12 and seven additional defects (CB-13a, b, c, d, e, g, h). All were fixed with regression tests. |
| 2 - adversarial re-audit of payments, refunds and settlements | Confirmed four additional defects (CB-13f, i, j, k). All were fixed with regression tests; no regression in the existing suite. |
| 3 - final re-audit of the newest changes, docs and clean artifact | No new reproducible Critical/High/Medium defect. Two low-risk data-quality/workflow items were documented (section 9). Full suite, Django checks, migration checks, Ruff, OpenAPI, compileall and a clean-directory artifact rerun passed. |
| 4 - financial and cross-cutting re-audit | Confirmed AUD-01..AUD-04 (two High, two Medium) in refunds and settlements, and AUD-R4-01..AUD-R4-04 (one High, two Medium, one Low) in transaction scope, lock order, stale verification and expiry loops. All were fixed with regression tests. |
| 5 - re-audit of the new two-phase refund boundary | Confirmed R5-01 and R5-02 (Critical double-refund paths), R5-03 (High) and R5-04 (Medium operational). All were fixed with regression tests; the suite grew from 260 to 272 passing tests. |

No Critical defect remains open. The two Critical paths confirmed in cycle 5
(provider call still inside a caller transaction; concurrent FAILED-refund
retry) were fixed and are covered by regression tests. The final SQLite
profile has `272 passed, 2 skipped`; the two skips are the documented
PostgreSQL-only concurrency tests and remain **NOT VERIFIED**.

## 3. Confirmed defect register

| ID | Severity | Status | Defect and root cause |
| --- | --- | --- | --- |
| CB-12 | High | FIXED, VERIFIED | A full refund/cancellation after physical receipt returned a `RESERVED` copy to `AVAILABLE` but left `cost_recognized_at_receipt=True` and the unit cost in `SUPPLIED_COGS`. A later resale posted no COGS; if the copy was not resold, inventory was understated and COGS overstated. |
| CB-13a | High | FIXED, VERIFIED | Reservation/quote expiry treated `LATE_SUCCESS` or `REFUNDED` payments as evidence of a paid sale, so a late or refunded orphan payment could pin a listing/reservation and order indefinitely. |
| CB-13b | High | FIXED, VERIFIED | A completed partial refund always attempted to restore the order to `PAID`, leaving it stuck in `REFUND_PENDING` (or hitting an invalid transition) instead of returning to the correct operational state. |
| CB-13c | High | FIXED, VERIFIED | `fail_supply` reversed only the supplier-purchase entry after a released copy had already received the CB-12 reclassification, leaving stranded `INVENTORY` and negative `SUPPLIED_COGS`. |
| CB-13d | High | FIXED, VERIFIED | Settlement payouts used the gross order amount and gross commission, ignoring completed partial refunds. The seller would be overpaid and commission revenue overstated. |
| CB-13e | Medium | FIXED, VERIFIED | A payout amount snapshotted before a later refund stayed stale until send; batch totals and the eventual provider amount could disagree with the ledger. |
| CB-13f | High | FIXED, VERIFIED | A refunded/cancelled/expired order could leave an unsent payout in `BATCHED`/`ON_HOLD`/`FAILED` with no automatic reversal, so `finalize_batch` could never complete and the payout remained eligible to be sent. |
| CB-13g | Medium | FIXED, VERIFIED | A dispute opened during `CANCELLATION_REVIEW` could bypass the pending cancellation; a seller-favourable resolution jumped directly to completed/ready instead of returning control to the cancellation review. |
| CB-13h | Medium | FIXED, VERIFIED | A seller-favourable dispute resolution on an unreceived SUPPLIED order set `READY_FOR_HANDOVER` without a deliverable copy, so delivery failed closed and the order could not progress. |
| CB-13i | High | FIXED, VERIFIED | A full refund could target a duplicate `LATE_SUCCESS` payment as if it were the captured sale, releasing inventory, marking the order `REFUNDED` and reversing the wrong payment's ledger. |
| CB-13j | High | FIXED, VERIFIED | A `LATE_SUCCESS` payment on a still-`AWAITING_PAYMENT` order could not be refunded because approval attempted an impossible transition, and the expiry job then treated the refunded payment as a captured sale, pinning the reservation. |
| CB-13k | Medium | FIXED, VERIFIED | Once the captured payment was fully refunded, `admin_full_refund` kept selecting that exhausted payment and could never return a remaining duplicate overpayment. |
| AUD-01 | High | FIXED, VERIFIED | The provider refund was called before re-validating the captured balance under a row lock. A stale `ADMIN_APPROVED`/`FAILED` refund could move money again, and a database rollback after provider success left the refund retryable. |
| AUD-02 | High | FIXED, VERIFIED | A payout moved to `ON_HOLD` could never be processed after the blocking condition cleared, so the seller's money and the batch finalization were deadlocked forever. |
| AUD-03 | Medium | FIXED, VERIFIED | A success webhook without `provider_transaction_id` was compared against other blank ids and rejected as a duplicate of any pending payment. |
| AUD-04 | Medium | FIXED, VERIFIED | Orders that completed after the day's settlement batch was finalized were never included in any later batch because the query filtered on the batch date window. |
| AUD-R4-01 | High | FIXED, VERIFIED | The provider refund call ran inside the database transaction. A rollback after provider success erased the refund claim and a retry could refund the buyer twice. Fixed with a two-phase claim/provider/finalize flow. |
| AUD-R4-02 | Medium | FIXED, VERIFIED | `apply_successful_payment` locked `Payment` before `Order`, inverting the `Order -> Payment` lock order used by refunds and settlements and risking a deadlock. |
| AUD-R4-03 | Medium | FIXED, VERIFIED | A failed server-side verification transitioned a stale payment object without re-locking, so a concurrent webhook verification could be overwritten or raise a spurious transition conflict. |
| AUD-R4-04 | Low | FIXED, VERIFIED | The reservation expiry sweep re-raised the first exception, contrary to its own comment, so one corrupt row stopped all remaining expiries in that run. |
| R5-01 | Critical | FIXED, VERIFIED | `decide_cancellation_request` and `fail_supply` called `admin_full_refund` inside their own atomic blocks. The round-4 phase-1 "commit" was therefore only a savepoint and the provider call still ran inside a transaction; a rollback could re-arm a completed refund. |
| R5-02 | Critical | FIXED, VERIFIED | FAILED refunds were excluded from every pending-refund guard, so a failed refund could be retried while another refund was `PROCESSING`; both could reach the provider against the same captured amount. |
| R5-03 | High | FIXED, VERIFIED | A FAILED full refund retried after the order had been restored (because a later request was rejected) could not transition to `REFUNDED`; provider-paid money stayed `PROCESSING` with the payment and ledger unchanged. |
| R5-04 | Medium | FIXED, VERIFIED | Both expiry sweeps swallowed every per-item error and returned `0`, so a systemic failure looked like a successful empty run to Celery and monitoring. |

Severity totals: Critical 2, High 14, Medium 9, Low 1. All are fixed and
verified by regression tests; none remain open.

## 4. CB-12 implementation

### Required behavior

For a still-`RESERVED` copy whose unit cost was recognized in `SUPPLIED_COGS`
at supplier receipt, release by a completed full refund or approved
cancellation now:

1. posts one balanced, append-only correction:

   ```
   Dr INVENTORY        unit_cost
       Cr SUPPLIED_COGS unit_cost
   ```

   with `entry_type=INVENTORY_COST_RESTORE`,
   `reference_type=INVENTORY_ITEM`, `reference_id=<InventoryItem UUID>`;
2. clears `cost_recognized_at_receipt` only after the correction is posted;
3. leaves the original supplier-purchase and receipt entries untouched;
4. leaves the direct-cost portion in `SUPPLIED_DIRECT_COSTS` (it was expensed at
   receipt and is not an inventory asset);
5. is idempotent per item, so a repeated release cannot double-restore; and
6. allows a later resale to post the normal `INVENTORY_COGS` entry exactly once.

### Implementation points

- `apps/ledger/services.py`
  - `restore_inventory_cost_on_release` posts the per-item correction and is
    idempotent through the journal reference.
  - `reverse_inventory_cost_restore` reverses that correction by reference for
    failed supply; the original correction is never edited.
- `apps/sourcing/services.py`
  - `release_inventory_for_order` restores and clears the flag before saving a
    released `RESERVED` copy.
  - `update_inventory_status` applies the same rule when an operator returns a
    flagged copy to `AVAILABLE`.
  - `fail_supply` reverses a CB-12 restore before reversing the supplier
    purchase.
- `apps/deliveries/services.py` / `post_inventory_sale_cogs`: a copy whose flag
  is false posts sale COGS; a copy sold without a physical receipt remains
  fail-closed as before.

### Partial refunds

A completed partial refund does not release a reservation and does not post
`INVENTORY_COST_RESTORE`. The order is restored to a usable state
(`CANCELLATION_REVIEW`, `DISPUTED`, `COMPLETED`, `READY_FOR_HANDOVER` or `PAID`,
then promoted to `READY_FOR_HANDOVER` when a deliverable SUPPLIED copy exists).
The copy stays reserved and its cost stays recognized. This is covered by
`test_cb12_partial_refund_after_receipt_keeps_reservation_and_never_restores_cost`.

### Ledger proof for the CB-12 scenario

- Receipt of the allocated copy: `Dr SUPPLIED_COGS / Cr SUPPLIER_PAYABLE` for
  the unit cost (plus direct cost and payable for the full purchase).
- Full refund release: `Dr INVENTORY / Cr SUPPLIED_COGS` for the unit cost;
  receipt COGS and restore cancel, leaving the unit cost in `INVENTORY`.
- Later resale: `Dr SUPPLIED_COGS / Cr INVENTORY` once. Direct cost remains
  recognized once. No entry is duplicated and no historical entry is changed.

## 5. CB-13 fixes

### Late/duplicate payment and reservation correctness (13a, 13i, 13j, 13k)

- `apps/reservations/services.py`: `PAID_PAYMENT_STATUSES` is only
  `VERIFIED`/`PARTIALLY_REFUNDED`. `LATE_SUCCESS` and `REFUNDED` no longer block
  reservation/listing expiry.
- `apps/orders/services.py`: sourcing quote expiry also ignores refunded orphan
  payments, so an unpaid order still terminalizes after a late payment is
  refunded.
- `apps/refunds/services.py`
  - `_captured_payment_ids` / `_payment_has_capture` / `_order_has_captured_payment`
    distinguish a captured sale from a late/duplicate success.
  - `_payment_for_refund` prefers the captured payment while it has refundable
    balance, then falls back to the latest successful payment with remaining
    balance. An exhausted captured payment can no longer strand a duplicate
    overpayment.
  - `_refund_is_order_level` prevents a duplicate-refund from releasing
    inventory, marking the captured order `REFUNDED`, or posting a second
    order-level reversal.
  - `_is_unpaid_late_refund_order` preserves an unpaid order's status, sets
    `refunded_at`, and leaves normal reservation/quote expiry in control.

### Partial-refund state recovery (13b)

`_restore_order_after_refund` returns a `REFUND_PENDING` order to:

1. `CANCELLATION_REVIEW` if a cancellation request is still pending;
2. `DISPUTED` if an open/under-review dispute exists;
3. `COMPLETED` if it was delivered;
4. `READY_FOR_HANDOVER` if handover was already reached;
5. otherwise `PAID`.

A SUPPLIED order restored to `PAID` is promoted to `READY_FOR_HANDOVER` when a
deliverable copy exists. Inventory is untouched.

### Failed supply after CB-12 (13c)

`fail_supply` now reverses any CB-12 `INVENTORY_COST_RESTORE` for each copy
before reversing the supplier purchase. A released copy that is later failed
therefore leaves neither a stranded inventory asset nor a negative COGS
balance. The purchase, copies and reversal remain auditable.

### Settlement netting and payout reversals (13d, 13e, 13f)

- `_refund_reductions_rial` reads completed `REFUND` ledger lines for the order.
  `_payout_amounts_rial` computes
  `commission = gross commission - reversed commission` and
  `seller amount = item price + shipping - commission - reversed seller payable`.
- Both snapshots are refreshed immediately before `process_payout` calls the
  provider, and batch totals are refreshed after recalculation.
- `_reverse_unsent_payout` marks a `BATCHED`/`ON_HOLD`/`FAILED` payout
  `REVERSED` with a `PayoutEvent` and audit record, but **no** payout journal
  entry: the completed refund/cancellation already cleared `SELLER_PAYABLE` and
  no money moved.
- `process_payout` reverses an unsent payout whose order is
  `REFUNDED`/`CANCELLED`/`EXPIRED`. `finalize_batch` performs the same cleanup
  for every remaining unsent payout before checking completion. `PROCESSING`
  and `PAID` payouts are never reversed automatically and still block refunds.
- Batch totals exclude `FAILED` and `REVERSED`; a fully reversed batch completes
  with zero amount and zero payout count.

### Disputes and cancellation review (13g, 13h)

- `CANCELLATION_REVIEW -> DISPUTED` and `DISPUTED -> CANCELLATION_REVIEW` are
  valid transitions.
- A seller-favourable resolution with a pending cancellation returns to
  `CANCELLATION_REVIEW`; the request is decided, not skipped.
- A seller-favourable resolution of an unreceived SUPPLIED order returns to
  `PAID`; receipt performs readiness. A deliverable copy still promotes to
  `READY_FOR_HANDOVER`.

## 6. Ledger mapping and balance verification

All postings use `post_journal_entry`, which enforces at least two lines,
exactly one positive side per line, total debits = total credits, positive
value, and idempotency by `(entry_type, reference_type, reference_id)`.

| Scenario | Debit | Credit |
| --- | --- | --- |
| C2C capture | `PROVIDER_CLEARING` total | `SELLER_PAYABLE` net, `COMMISSION_REVENUE` commission |
| SUPPLIED capture | `PROVIDER_CLEARING` total | `SUPPLIED_SALES_REVENUE` total |
| Supplier receipt | `SUPPLIED_COGS` allocated unit cost, `INVENTORY` other unit cost, `SUPPLIED_DIRECT_COSTS` direct cost | `SUPPLIER_PAYABLE` total purchase cost |
| Stock sale | `SUPPLIED_COGS` unit cost | `INVENTORY` unit cost |
| CB-12 release | `INVENTORY` unit cost | `SUPPLIED_COGS` unit cost |
| C2C refund | `SELLER_PAYABLE` seller share, `COMMISSION_REVENUE` commission share | `PROVIDER_CLEARING` refund amount |
| SUPPLIED refund | `SUPPLIED_SALES_REVENUE` refund amount | `PROVIDER_CLEARING` refund amount |
| Confirmed payout | `SELLER_PAYABLE` payout amount | `PROVIDER_CLEARING` payout amount |
| Payout reversal before send | no entry | no entry; refund already cleared the payable |
| Late/duplicate refund | no entry | no entry; the payment was never captured |

Approved cancellation uses the full-refund path plus inventory release/restore,
so it is covered by the refund and CB-12 rows. Tests assert persisted debit and
credit totals, zero seller/commission/clearing balances after full refund and
payout, and no duplicate entry on retry. The complete ledger is derived from
immutable lines; there is no mutable balance column.

## 7. Tests and quality gates

Final SQLite profile:

```
272 passed, 2 skipped in 21.09s
```

Per-module collection:

| Module | Tests |
| --- | ---: |
| `tests/test_accounts.py` | 23 |
| `tests/test_api_surface.py` | 20 |
| `tests/test_bank_accounts.py` | 28 |
| `tests/test_ledger.py` | 20 |
| `tests/test_listings_orders.py` | 17 |
| `tests/test_payments.py` | 28 |
| `tests/test_reconciliation.py` | 24 |
| `tests/test_refunds_disputes.py` | 33 |
| `tests/test_settlements.py` | 22 |
| `tests/test_sourcing.py` | 59 |
| **Total** | **274 collected (272 pass, 2 skip)** |

The two skips are:

1. `test_two_concurrent_orders_cannot_allocate_same_copy`
2. `test_concurrent_cancellation_and_late_receipt_never_allocate_to_inactive_order`

Both require real PostgreSQL row locks and remain **SKIP / NOT VERIFIED**.

Regression coverage added or extended for the defects in this report:

- CB-12: `test_cb12_full_refund_after_receipt_reclassifies_cost_and_resale_posts_cogs_once`,
  `test_cb12_partial_refund_after_receipt_keeps_reservation_and_never_restores_cost`,
  `test_fail_supply_after_cb12_release_reverses_restore_and_purchase`,
  `test_cb12_historical_reconciliation_command_restores_only_available_copies`.
- CB-13a/13j: `test_late_success_before_expiry_job_still_releases_reservation`,
  `test_admin_can_refund_late_payment_before_the_expiry_job_runs`,
  `test_late_payment_on_cancelled_order_can_be_refunded`.
- CB-13b/g/h: `test_partial_refund_while_supplied_order_paid_restores_paid_and_fulfilment`,
  `test_rejected_refund_while_supplied_order_paid_restores_paid_not_ready`,
  `test_dispute_during_cancellation_review_returns_to_review_on_seller_decision`,
  `test_dispute_resolved_for_seller_on_unreceived_supplied_order_returns_paid`.
- CB-13d/e/f: `test_partial_refund_before_handover_reduces_seller_payout`,
  `test_refund_after_batching_recalculates_payout_before_send`,
  `test_full_refund_after_batching_reverses_unpaid_payout`,
  `test_finalize_batch_reverses_unsent_payout_for_refunded_order`.
- CB-13i/k: `test_full_refund_prefers_captured_payment_over_late_duplicate`,
  `test_refund_of_late_duplicate_does_not_mark_captured_order_refunded`,
  `test_admin_full_refund_returns_duplicate_after_captured_payment_is_exhausted`.
- Round 4 audit (AUD-01..04):
  `test_admin_full_refund_refuses_while_another_refund_is_pending`,
  `test_stale_approved_refund_above_remaining_balance_never_calls_provider`,
  `test_held_payout_resumes_after_dispute_resolved_for_seller`,
  `test_order_completed_after_batch_finalized_is_settled_by_next_batch`,
  `test_webhook_without_transaction_id_is_not_treated_as_duplicate`.
- Round 4 cross-cutting (AUD-R4-01..04):
  `test_refund_phase_failure_after_provider_success_is_not_retried`,
  `test_stale_failed_verification_does_not_downgrade_verified_payment`,
  `test_one_bad_reservation_does_not_block_other_expiries`.
- Round 5 (R5-01..04):
  `test_cancellation_approval_defers_provider_call_until_after_commit`,
  `test_failed_refund_retry_cannot_race_a_pending_refund`,
  `test_failed_full_refund_retried_after_order_restored_completes`,
  `test_expiry_job_raises_when_every_due_reservation_fails`.

Quality gates (final work copy):

| Gate | Result |
| --- | --- |
| `pytest -q` (SQLite) | PASS - 272 passed, 2 skipped |
| `ruff check .` | PASS - all checks passed |
| `manage.py check` | PASS - 0 issues |
| `manage.py makemigrations --check --dry-run` | PASS - no changes detected |
| `manage.py migrate --plan` | PASS - complete migration graph; no broken dependency |
| `compileall apps common config tests` | PASS - 0 errors |
| OpenAPI generation | PASS - regenerated schema byte-identical to `docs/openapi.yaml` (SHA-256 `AE17740E4C9CCF3403A1673A1DF3DDDD6E7650A92509C57E2A87109172DA8436`) |
| `manage.py check --deploy --settings=config.settings.test` | 5 expected environment warnings (HSTS, SSL redirect, test secret key, secure session/CSRF cookies); not a business-rule failure |
| PostgreSQL / row locks / concurrency | **SKIP - NOT VERIFIED** |
| Real provider certification | **NOT RUN - out of scope** |
| Production deployment smoke | **NOT RUN - out of scope** |

A clean directory was created from the final delivered ZIP, and the full suite
was rerun from that exact source: `272 passed, 2 skipped`. The final artifact
SHA-256 is recorded in the delivery response and the adjacent `.sha256` file.

## 8. PostgreSQL status and unverified scenarios

No PostgreSQL server, `psql`, `initdb` or Docker runtime was available. **No
PostgreSQL result is claimed as PASS.** The following remain unverified:

- execution of all 29 project migrations on PostgreSQL 16+ (they are verified
  only by the SQLite test database and migration-plan check);
- `select_for_update` behavior under real concurrent transactions;
- partial unique constraints, check constraints and indexes under PostgreSQL;
- the two skipped same-copy allocation and cancellation-vs-late-receipt races;
- concurrent payment capture, duplicate payment verification, refund approval,
  refund processing, payout processing and batch finalization;
- refund-vs-payout and settlement-vs-refund lock ordering races;
- database-level append-only triggers and grants from
  `scripts/postgres_append_only.sql`, and their verification script.

Exact setup and execution commands when a PostgreSQL 16+ server exists:

```powershell
$env:TEST_DB = "postgres"
$env:DB_NAME = "campusbook"
$env:DB_USER = "campusbook"
$env:DB_PASSWORD = "<local-test-password>"
$env:DB_HOST = "127.0.0.1"
$env:DB_PORT = "5432"
$env:DB_TEST_NAME = "test_campusbook"
.\.venv\Scripts\python.exe -m pytest -q
```

For a disposable local server, if Docker is available:

```powershell
docker run --name campusbook-postgres -e POSTGRES_DB=campusbook `
  -e POSTGRES_USER=campusbook -e POSTGRES_PASSWORD=<local-test-password> `
  -p 5432:5432 -d postgres:16
.\.venv\Scripts\python.exe manage.py migrate --noinput
psql -v ON_ERROR_STOP=1 -v app_role=campusbook_app -d campusbook `
  -f scripts/postgres_append_only.sql
psql -v ON_ERROR_STOP=1 -d campusbook -f scripts/postgres_append_only_verify.sql
```

Until these commands are executed successfully and the results are attached,
the correct status is **SKIP / NOT VERIFIED**, not PASS.

## 9. Historical reconciliation and deployment prerequisites

### Historical CB-12 reconciliation

The migration `sourcing.0004_inventoryitem_cost_recognized_at_receipt` backfills
the flag for historical copy 1 of order-linked purchases. Copies released
before the CB-12 fix can therefore be `AVAILABLE` with the flag still true and
no restore entry. After deploying the code and applying migrations:

```powershell
.\.venv\Scripts\python.exe manage.py reconcile_cb12_inventory_cost
```

This is a dry run by default: it lists each affected item, purchase, unit cost
and allocation, and the rial total that would move from `SUPPLIED_COGS` to
`INVENTORY`. Review and approve the output, then:

```powershell
.\.venv\Scripts\python.exe manage.py reconcile_cb12_inventory_cost --apply
```

Rules and safeguards:

- only `AVAILABLE` copies with `cost_recognized_at_receipt=True` are candidates;
- `SOLD` copies are never reclassified (their cost was genuinely consumed);
- `RESERVED` copies are corrected by the normal release path, not by the
  command;
- `--apply` posts one idempotent `INVENTORY_COST_RESTORE` per item and writes
  `inventory.historical_cost_reconciled` audit records;
- rerunning is safe: an existing correction is not duplicated (the flag is
  cleaned up);
- run this before reselling historical `AVAILABLE` stock, then verify the trial
  balance and spot-check the created entries.

### Deployment prerequisites

1. Back up the database and review the migration plan.
2. Apply all existing migrations (`manage.py migrate --noinput`); no new
   migration is introduced by this remediation.
3. Run the historical reconciliation dry run and obtain approval before
   `--apply`.
4. Configure production environment variables, HTTPS/HSTS/secure cookies and an
   approved provider profile. The sandbox/disabled providers do not certify real
   money movement.
5. Install and verify the PostgreSQL append-only controls as the schema owner,
   using a runtime role that does not own the tables.
6. Run the full SQLite suite and the PostgreSQL/concurrency suite in the target
   environment; attach results before go-live.
7. Run Celery worker/beat for reservation expiry, sourcing expiry, settlement
   batches and reconciliation jobs; monitor `PROCESSING`/`FAILED`/`ON_HOLD`
   payouts and open discrepancies.

## 10. Modified files

Relative to the delivered ZIP (4 added, 18 changed, 0 removed):

Added:

- `apps/sourcing/management/__init__.py`
- `apps/sourcing/management/commands/__init__.py`
- `apps/sourcing/management/commands/reconcile_cb12_inventory_cost.py`
- `docs/CB_12_CB_13_REMEDIATION_REPORT.md` (this report)

Changed:

- `README.md`
- `apps/disputes/services.py`
- `apps/ledger/services.py`
- `apps/orders/services.py`
- `apps/payments/services.py`
- `apps/refunds/services.py`
- `apps/reservations/services.py`
- `apps/settlements/services.py`
- `apps/sourcing/services.py`
- `docs/accounting-ledger.md`
- `docs/business-rules.md`
- `docs/local-development.md`
- `docs/testing.md`
- `tests/test_listings_orders.py`
- `tests/test_payments.py`
- `tests/test_refunds_disputes.py`
- `tests/test_settlements.py`
- `tests/test_sourcing.py`

No migration file, serializer, route or API request/response schema changed.
`docs/openapi.yaml` remains byte-identical to a fresh generation.

## 11. Remaining risks and low-risk items

1. **PostgreSQL/concurrency:** the entire database-lock, constraint and
   append-only story is unverified on PostgreSQL. This is the main release
   blocker.
2. **Real providers:** payment, refund, payout and bank verification adapters are
   sandbox/disabled only. Refund provider calls now run outside database
   transactions in two phases (claim `PROCESSING`, provider I/O, finalize), and
   the cancellation/failed-supply callers defer processing until after their
   transaction commits. Provider idempotency keys, timeout reconciliation and
   certification are still required for a real integration: a provider
   exception marks the refund `FAILED`, which an operator may retry, so the
   provider outcome must be reconciled manually when the call is ambiguous.
3. **Off-ledger late/duplicate payments:** these are intentionally not captured
   in the ledger. Their refund is tracked by the `Payment`/`Refund` records but
   posts no journal entry. Reconciliation must account for the provider-side
   cash movement; this is a documented design limitation, not a hidden posting.
4. **Low-risk orphaned cancellation:** a buyer-favourable dispute resolution can
   leave a pending cancellation request on an order that moves to
   `REFUND_PENDING`/`REFUNDED`. There is no money or inventory effect, but an
   administrator should close the request explicitly. It is documented here
   rather than auto-decided because cancellation and refund are separate
   business decisions.
5. **Low-risk stale allocation on damaged stock:** `fail_supply` may leave
   `allocated_order_id` on a `DAMAGED` copy for traceability. `DAMAGED` is
   excluded from availability, allocation and delivery, so this is a reporting
   detail only.
6. **Historical reconciliation limitation:** the command intentionally corrects
   only historical `AVAILABLE` copies. Historical `RESERVED` copies are
   corrected on normal release; historical `SOLD` copies are not reclassified.
7. **Deployment/security:** no production deployment, TLS/proxy setup, security
   review, load test, backup/restore drill or real provider certification was
   performed. The five `check --deploy` warnings under test settings must be
   resolved by the production settings and infrastructure.
8. **Refunds after payout:** a refund while a payout is `PROCESSING`/`PAID` is
   blocked by design and requires manual recovery/reconciliation.

## 12. Readiness statement

- **CB-12 acceptance:** met. Full refund after receipt reclassifies the unit cost
  to `INVENTORY`, clears the receipt flag, posts a balanced immutable idempotent
  correction, and a later resale recognizes COGS exactly once. Partial refunds
  neither release inventory nor reclassify cost.
- **Functional backend (SQLite profile):** no known reproducible
  Critical/High/Medium defect remains after five audit/fix/re-audit cycles.
- **Staging/sandbox:** ready with conditions, subject to the PostgreSQL and
  provider checks above.
- **Production financial go-live:** **NOT READY**. Required before approval:
  successful PostgreSQL migration/concurrency/append-only runs, real provider
  certification, historical reconciliation approval and execution, production
  security/deployment gates, and an independent operational sign-off.

This report does not claim PostgreSQL, concurrency, real-provider or production
verification.

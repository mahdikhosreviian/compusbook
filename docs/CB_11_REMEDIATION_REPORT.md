# CB-11 Remediation Report

Date: 2026-12-07

Scope: complete the backend audit and remediate CB-11 (a late physical receipt
for a cancelled/refunded or otherwise inactive SUPPLIED order must never
allocate inventory to that order), plus the additional confirmed lifecycle,
ledger and refund defects found while proving it. No production system, real
database, real payment/refund/payout or SMS provider was used. No commit or push
was made.

Verdict: **READY WITH CONDITIONS** (see section 10).

## 1. Confirmed defects

| ID | Severity | Defect | Root cause |
| --- | --- | --- | --- |
| CB-11a | High | A late receipt for a `CANCELLED`, `REFUNDED`, `EXPIRED`, `COMPLETED` or not-yet-paid SUPPLIED order allocated copy 1 to that inactive order and left it `RESERVED` forever. The copy could not be delivered and was not returned to free stock. | `_create_inventory_items_for_purchase` treated any non-null `purchase.order_id` as an allocation target. It never checked the linked order's status. |
| CB-11b | High | The same receipt expensed the copy to `SUPPLIED_COGS` even though it was not sold on a live order. That understated inventory and overstated cost of goods; a later legitimate sale could also post a second cost. | `post_supplier_purchase_entry` inferred `cogs_quantity = 1` solely from `purchase.order_id`. It never received the number of copies actually allocated at receipt. |
| CB-11c | Medium | If receipt arrived while an order was in `CANCELLATION_REVIEW` and the cancellation was then rejected, the order returned to `PAID` with a physically deliverable copy but never moved to `READY_FOR_HANDOVER`. Delivery remained blocked. | Receipt only performed the readiness transition from `PAID`. The cancellation-rejection path restored `previous_order_status` without re-checking deliverability. |
| CB-11d | Medium | Multiple partial refunds whose amounts do not divide the commission evenly left a small residual `COMMISSION_REVENUE` balance after the payment was fully refunded. | Each refund reversed `floor(refund_amount × commission / total)` independently. Flooring is sub-additive, so the final refund did not reverse the remaining commission. |
| CB-11e | High | A late/orphan successful payment on a `CANCELLED` or `EXPIRED` order could not be refunded: approving the refund attempted an impossible order transition to `REFUND_PENDING`. | `decide_refund` required the normal order transition for every order, including terminal orders whose late payment was never captured in the ledger. |
| CB-11f | High | `fail_supply` could damage a copy reserved for a different order. The other paid order was left `READY_FOR_HANDOVER` without a deliverable copy, and the failure path could still reverse/refund the linked purchase. | The reserved-copy guard covered manual purchases (`order_id = NULL`) but not extra copies of an order-linked purchase that normal reservation had allocated to another order. |

No Critical defect was found.

## 2. Fixes

### CB-11 allocation and cost recognition

- `apps/sourcing/services.py`
  - Added `_order_accepts_inventory_allocation`: only `PAID`,
    `READY_FOR_HANDOVER`, `CANCELLATION_REVIEW`, `DISPUTED` and
    `REFUND_PENDING` may own a reserved copy at receipt.
  - `_create_inventory_items_for_purchase` now receives the locked order and
    reserves copy 1 only when the order is live, belongs to the purchase and
    does not already own a `RESERVED`/`SOLD` copy. Every other copy, including
    every copy of a late receipt for an inactive order, is created `AVAILABLE`
    with `allocated_order = NULL`.
  - `mark_purchase_received` counts the copies actually allocated to the linked
    order and passes that count explicitly to the ledger. It audits the
    allocated count and the order status. A `PAID` order still moves to
    `READY_FOR_HANDOVER` only when the new copy passes deliverability checks.
- `apps/sourcing/models.py` + migration
  `apps/sourcing/migrations/0004_inventoryitem_cost_recognized_at_receipt.py`
  - Added `InventoryItem.cost_recognized_at_receipt`. True means that copy's
    unit cost was already expensed to `SUPPLIED_COGS` at supplier receipt, so a
    later sale must not post COGS again.
  - The migration backfills `True` for historical copy 1 of order-linked
    purchases, matching the old ledger behavior, and leaves all other copies
    false.
- `apps/ledger/services.py`
  - `post_supplier_purchase_entry` accepts explicit `cogs_quantity`, validates
    it against the purchase quantity, and debits only that quantity to
    `SUPPLIED_COGS`. Remaining copies debit `INVENTORY`; direct costs still
    debit `SUPPLIED_DIRECT_COSTS`; one `SUPPLIER_PAYABLE` credit remains.
  - `post_inventory_sale_cogs` uses the per-copy flag instead of
    `purchase.order_id`, so a late-receipt free copy posts sale COGS exactly
    once when a normal reservation later sells it.

### CB-11 lifecycle, refunds and failure isolation

- `apps/orders/services.py`: when a cancellation is rejected and restores the
  order to `PAID`, a SUPPLIED order with a deliverable copy now transitions to
  `READY_FOR_HANDOVER`.
- `apps/refunds/services.py`
  - Commission reversal is cumulative: it computes the commission owed on all
    refunds to date and subtracts the commission already reversed on earlier
    refund entries. Zero-valued ledger lines are omitted. A fully refunded C2C
    payment now ends with zero `COMMISSION_REVENUE`.
  - `decide_refund` and full-refund completion tolerate only the impossible
    `CANCELLED`/`EXPIRED` order transition. The refund and payment remain the
    financial truth; the terminal order is not revived. All other transition
    failures still raise.
- `apps/sourcing/services.py::fail_supply`: refuses to fail any purchase whose
  copy is reserved for another order, in addition to the existing sold/manual
  reservation guards. The failure path leaves the purchase, the other order and
  the ledger untouched.

## 3. Preserved behavior

- SUPPLIED payment leaves the order `PAID`; receipt creates the allocated copy
  and moves it to `READY_FOR_HANDOVER`; delivery fails closed without the
  validated allocated `RESERVED` copy.
- `REFUND_PENDING` remains allocation-eligible: the copy stays reserved and its
  cost is expensed at receipt. If the refund completes, the existing full-refund
  release path returns the copy to `AVAILABLE`; if the refund is rejected, the
  order can still be fulfilled.
- A late receipt for an inactive order creates free stock only. It is not
  assigned to another order automatically; another order must reserve it through
  the normal offer/payment path.
- Cancellation after physical receipt leaves the supplier purchase `RECEIVED`
  and its cost in the ledger. Releasing the copy does not rewrite supplier cost.
- C2C order, payment, refund and delivery behavior is unchanged.

## 4. Changed files

| File | Change |
| --- | --- |
| `apps/sourcing/services.py` | Inactive-order allocation guard, explicit receipt COGS count, cancellation-review readiness, cross-order fail-supply guard |
| `apps/sourcing/models.py` | `InventoryItem.cost_recognized_at_receipt` |
| `apps/sourcing/migrations/0004_inventoryitem_cost_recognized_at_receipt.py` | New field plus historical copy-1 backfill |
| `apps/ledger/services.py` | Explicit `cogs_quantity`; per-copy sale COGS decision |
| `apps/orders/services.py` | Restore readiness after rejected cancellation when a deliverable copy exists |
| `apps/refunds/services.py` | Cumulative commission reversal; terminal-order late-payment refunds |
| `tests/test_sourcing.py` | CB-11, concurrency, fail-supply and lifecycle tests |
| `tests/test_ledger.py` | Inactive-order receipt posts inventory, not COGS |
| `tests/test_refunds_disputes.py` | Split-refund rounding and late-payment refund tests |
| `docs/business-rules.md` | Receipt/allocation/delivery and fail-supply rules |
| `docs/accounting-ledger.md` | Supplier and sale COGS recognition rules |
| `docs/data-dictionary.md` | New inventory field |
| `docs/erd.md` | Late-receipt stock relationship note |
| `docs/testing.md` | Counts, CB-11 coverage, quality gates |
| `README.md` | Baseline counts and report links |
| `docs/CB_11_REMEDIATION_REPORT.md` | This report |

No API request/response field, route or serializer changed, so
`docs/openapi.yaml` was not regenerated.

## 5. Tests added

Eleven tests were added. Nine pass on SQLite; two are PostgreSQL-only
concurrency tests and are reported as SKIP, never PASS.

### `tests/test_sourcing.py` (8)

1. `test_late_receipt_for_refunded_order_creates_unallocated_stock` — refunded
   before receipt: `AVAILABLE`, no allocation, `INVENTORY` not `SUPPLIED_COGS`,
   supplier payable still posted.
2. `test_late_receipt_for_cancelled_order_creates_unallocated_stock` — same for
   a legacy cancelled order.
3. `test_receipt_during_refund_pending_reserves_until_refund_completes` — copy
   stays reserved and COGS is posted while the refund is pending; completing the
   refund releases it to `AVAILABLE`.
4. `test_repeated_late_receipt_for_refunded_order_has_no_duplicate_side_effects`
   — second receipt is rejected with no duplicate item or journal entry.
5. `test_late_receipt_stock_is_usable_only_through_normal_reservation` — the
   free copy is not auto-assigned; a later order reserves it, receives it,
   completes delivery and posts sale COGS once.
6. `test_receipt_during_cancellation_review_then_rejection_restores_readiness` —
   rejection moves the order to `READY_FOR_HANDOVER` and delivery completes.
7. `test_failure_cannot_damage_copy_reserved_for_another_order` — failure is
   rejected with `purchase_inventory_reserved`; no reversal, refund or inventory
   damage.
8. `test_concurrent_cancellation_and_late_receipt_never_allocate_to_inactive_order`
   — PostgreSQL-only race test; SKIPPED on SQLite.

### `tests/test_ledger.py` (1)

9. `test_inactive_order_receipt_posts_inventory_not_cogs` — unit-level proof of
   the explicit COGS quantity, including direct costs and the payable total.

### `tests/test_refunds_disputes.py` (2)

10. `test_split_refund_reverses_commission_exactly_without_rounding_residue` —
    four tranches fully refund the payment and leave seller payable, commission
    revenue and provider clearing at zero.
11. `test_late_payment_on_cancelled_order_can_be_refunded` — a `LATE_SUCCESS`
    payment on a cancelled order refunds fully; the order stays `CANCELLED` and
    no synthetic ledger reversal is created.

## 6. Verification results

Full suite on the default SQLite test profile:

```
243 passed, 2 skipped
```

Collected total: 245. Failures: 0. The two skips are:

- `test_two_concurrent_orders_cannot_allocate_same_copy`
- `test_concurrent_cancellation_and_late_receipt_never_allocate_to_inactive_order`

Module totals:

| Module | Collected | Result |
| --- | ---: | --- |
| `tests/test_sourcing.py` | 52 | 50 passed, 2 skipped |
| `tests/test_ledger.py` | 20 | 20 passed |
| `tests/test_refunds_disputes.py` | 22 | 22 passed |
| Remaining modules | 151 | 151 passed |

Quality gates:

| Gate | Result |
| --- | --- |
| `pytest` (SQLite) | PASS — 243 passed, 2 skipped, 0 failed |
| `ruff check .` | PASS — All checks passed |
| `manage.py check --settings=config.settings.test` | PASS — 0 issues |
| `makemigrations --check --dry-run` | PASS — No changes detected |
| `manage.py spectacular` | PASS — exit 0, 0 errors, 0 warnings |
| `compileall apps common config tests` | PASS |
| PostgreSQL migration/concurrency | NOT VERIFIED — SKIP |
| Real provider sandbox/certification | NOT VERIFIED — out of scope |

## 7. Re-audit CB-01 to CB-11

| Item | Re-audit result |
| --- | --- |
| CB-01 multi-quantity fulfillment | PASS on SQLite. Per-order purchase uniqueness, request→offer locking, isolated failure and inventory states unchanged; CB-11 guards use the same explicit order link. |
| CB-02 IBAN at rest | PASS at application layer. Encryption, fingerprint, masking and partial-save handling unchanged; no new plaintext path. Key-manager/DB encryption controls remain unprovisioned. |
| CB-03 supplier payable/COGS | PASS. Receipt now posts COGS only for actually allocated copies; extra and inactive-order copies stay in `INVENTORY`; one payable credit; idempotent. |
| CB-04 payer mismatch | PASS. No order/payment/ledger side effect on mismatch. |
| CB-05 provider calls outside transactions | PASS in sandbox. No change to initiation, timeout, callback or reconciliation behavior. |
| CB-06 buyer-only delivery | PASS. Documentation and service still buyer-only; no supplier/admin completion path. |
| CB-07 append-only | PASS at application layer. QuerySet/instance guards unchanged; PostgreSQL triggers NOT VERIFIED. |
| CB-08 manual failure isolation | PASS. Manual purchases still never refund an order; cross-order reserved-copy guard strengthened. |
| CB-09 per-copy inventory | PASS. One row per copy, stock reuse, release semantics and COGS-once behavior preserved; `cost_recognized_at_receipt` adds the missing per-copy cost state. |
| CB-10 physical receipt/delivery | PASS. Delivery still requires a received, reserved, edition-matched copy allocated to the order; failed delivery writes nothing. |
| CB-11 inactive-order late receipt | PASS on SQLite. No allocation to inactive orders; free stock; inventory (not COGS) debit; payable posted; `REFUND_PENDING` and `CANCELLATION_REVIEW` handled; repeat receipt idempotent. The cancellation-vs-receipt race is SKIPPED because PostgreSQL is unavailable. |

No regression was found in C2C, SUPPLIED, finance, inventory, security,
idempotency, audit or cancellation/refund behavior covered by the existing
suite.

## 8. PostgreSQL and external dependencies

- `psql`, `postgres` and `docker` are not installed in the delivery
  environment. No PostgreSQL server is available.
- The migration `sourcing.0004` was validated with `makemigrations --check` and
  executed by the SQLite test database. It was **not** executed on PostgreSQL.
- Real row locks, partial unique constraints and the database-level append-only
  trigger/grants were **not** executed or verified.
- Sandbox payment/bank/payout providers are used in tests only. No real
  supplier, payment, refund, payout or SMS provider was contacted.
- PostgreSQL and provider certification remain **NOT VERIFIED**, not PASS.

## 9. Remaining issues and conditions

No confirmed code defect remains in the audited scope. The following conditions
apply to promotion beyond the review environment:

1. Run the full suite on PostgreSQL before production use, including the two
   skipped concurrency tests and the existing PostgreSQL-marked checks.
2. Apply migration `sourcing.0004` before starting the new application code and
   stop old workers during the migration. The backfill marks historical
   order-linked copy 1 as cost-recognized; rows created by old code after the
   migration would not receive that flag. A normal stop → migrate → start
   deployment avoids this.
3. The migration does not rewrite historical journal entries. If a deployed
   database already contains late receipts that were posted to `SUPPLIED_COGS`
   under the old logic, reconcile those entries and post an adjustment rather
   than assuming the new code retroactively corrected them.
4. Existing PostgreSQL append-only triggers/grants must be applied and verified
   separately (`scripts/postgres_append_only.sql`,
   `scripts/postgres_append_only_verify.sql`).
5. Real provider integration, contract certification, webhook security in the
   deployed environment, key management and production deployment controls
   remain outside this remediation.

## 10. Readiness

The remediated backend is **READY WITH CONDITIONS**.

All audited application-level defects found in this pass are fixed with
reproduction tests. The default suite is green at 243 passed, 2 skipped, and all
non-PostgreSQL quality gates pass. Readiness for a later phase is conditional on
executing the PostgreSQL migration/concurrency verification and applying the
deployment/data-reconciliation conditions in section 9. PostgreSQL results must
never be reported as PASS until that run exists.

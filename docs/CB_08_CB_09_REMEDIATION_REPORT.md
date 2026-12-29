# CB-08 / CB-09 Remediation Report

Date: 2026-12-07

Scope: only CB-08 (manual supplier-purchase failure must not refund an unrelated
order) and CB-09 (complete physical inventory and reuse stock for SUPPLIED
orders), plus required tests, migration and documentation. No CB-01–CB-07
behavior was rewritten and no real database, payment, refund, SMS or production
system was used.

## 1. Exact causes

### CB-08

`apps/sourcing/services.py::fail_supply` selected an order in two different ways:

```python
if purchase.order_id:
    order = Order.objects.filter(pk=purchase.order_id)...
else:
    order = Order.objects.filter(sourcing_offer_id=purchase.offer_id)...
```

The `else` branch was intended for legacy rows but is unsafe for manual stock
purchases. A manual purchase deliberately has `order_id=NULL`; the function then
picked the most recent order for the same offer and could run
`admin_full_refund` against that customer's paid order. The fallback created a
financial link that never existed in the data model and made manual stock
failure able to refund an unrelated order.

### CB-09

- `InventoryItem.purchase` was `OneToOneField`. A `SupplierPurchase` with
  `quantity=3` therefore produced only one inventory row, whose `cost_rial` was
  the total purchase cost rather than one copy's cost.
- `mark_order_paid` always called `create_purchase_for_paid_order` for SUPPLIED
  orders. It never checked sellable stock, so existing inventory could not
  satisfy a new order.
- There was no explicit order allocation on inventory, no per-copy copy number,
  no safe reservation/release path, and delivery only changed an inventory row
  linked directly to the order's purchase.
- `update_inventory_status` accepted arbitrary transitions, including
  `DAMAGED -> AVAILABLE`, so damaged stock could become sellable again.
- Selling manual stock did not transfer its inventory asset cost to COGS.

## 2. Chosen model and rationale

**Model A: one `InventoryItem` per physical copy** was selected.

Reasons:

- Each copy needs independent condition and lifecycle (`AVAILABLE`,
  `RESERVED`, `SOLD`, `DAMAGED`), which an aggregate row cannot express without
  additional per-state counters and allocation tables.
- Physical-copy traceability is required: purchase, copy number, per-copy cost,
  current order and audit history must identify the exact unit.
- Row-level locking on one copy is the simplest correct way to prevent two
  orders from taking the same unit.
- Accounting is per copy: a stock sale transfers that copy's unit cost from
  `INVENTORY` to `SUPPLIED_COGS` exactly once.
- It is additive and migration-safe: existing rows become copy 1, and missing
  copies are created with stable copy numbers.

The aggregate model was rejected for this mission because it would require
separate reservation/allocation rows and per-state counters, increasing
complexity while reducing physical traceability.

## 3. Changed files

Application code:

- `apps/sourcing/models.py`
  - `InventoryItem.purchase` changed from `OneToOneField` to `ForeignKey`
    (`related_name="inventory_items"`).
  - Added nullable `allocated_order` FK with `related_name="allocated_inventory_items"`.
  - Added `copy_number`, per-purchase/copy unique constraint, copy-number check,
    allocation/status index and `is_stock_inventory` property.
- `apps/sourcing/services.py`
  - CB-08: `fail_supply` now uses only `purchase.order_id`; the offer/latest-order
    fallback was removed.
  - Per-copy receipt: one item per purchase quantity, per-copy landed cost.
  - Reservation, release, stock-first paid-order sourcing and status-transition
    rules.
  - Failure guards for already-sold stock and for manual purchases whose copy is
    reserved for an order.
- `apps/orders/services.py`
  - Payment uses stock first, then the existing supplier-purchase path.
  - Unpaid cancellation, approved cancellation and quote expiry release only
    that order's reservations.
- `apps/deliveries/services.py`
  - Buyer completion marks the allocated stock copy `SOLD`, rejects a damaged
    allocation, and posts stock COGS once.
- `apps/refunds/services.py`
  - A completed full refund releases only that order's remaining reservations.
- `apps/ledger/services.py`
  - Supplier receipt splits an order-linked copy to COGS from any extra stock
    copies.
  - Added idempotent `post_inventory_sale_cogs`.
- `apps/sourcing/serializers.py`, `apps/sourcing/views.py`,
  `apps/sourcing/admin.py`
  - Additive read-only inventory fields `allocated_order` and `copy_number`;
    inventory filters for purchase/allocation. Existing fields and endpoints
    remain compatible.

Migration:

- `apps/sourcing/migrations/0003_inventoryitem_allocated_order_and_more.py`

Tests:

- `tests/test_sourcing.py` (existing manual-inventory test updated; 14 new tests)
- `tests/test_ledger.py` (one new linked multi-copy COGS/stock split test)

Documentation:

- `docs/CB_08_CB_09_REMEDIATION_REPORT.md` (this report)
- `docs/accounting-ledger.md`
- `docs/business-rules.md`
- `docs/erd.md`
- `docs/data-dictionary.md`
- `docs/testing.md`
- `docs/BACKEND_REMEDIATION_REPORT.md` (CB-09 supersession note)
- `README.md`
- `docs/openapi.yaml` (regenerated)

## 4. Migration

`0003_inventoryitem_allocated_order_and_more.py` performs:

1. Add `allocated_order` and `copy_number` (existing rows receive copy 1).
2. Alter `purchase` from one-to-one to foreign key without deleting rows.
3. Run `split_purchase_inventory`:
   - For every `RECEIVED` purchase with a book edition, ensure copy rows
     `1..quantity` exist using `get_or_create`.
   - Convert a legacy row's total `cost_rial` to per-copy landed cost
     (`unit_cost + direct_cost`).
   - Backfill `allocated_order` for an order-linked copy and set an available
     legacy row to `RESERVED` when it belongs to that order.
   - Preserve every existing row and never delete financial or purchase history.
   - The function is repeatable: copy numbers are stable and unique.
4. Add the allocation/status index and constraints.

Reverse migration is intentionally a no-op for the data step. Rolling back the
schema must not delete expanded physical-copy history. Ledger entries are never
edited by this migration. The migration was applied only to the throwaway SQLite
test database during pytest and `makemigrations --check`; it was **not** run
against a real or production database.

Known legacy edge: old code only created order-linked purchases with quantity 1.
If an out-of-band legacy row had an order link and quantity greater than 1, the
migration creates the extra stock copies, but the historical ledger entry cannot
be rewritten because the ledger is append-only. This is documented as a residual
data-reconciliation issue, not silently corrected.

## 5. New tests and results

All tests below pass on SQLite except the PostgreSQL-only concurrency test.

CB-08:

| Test | Result |
| --- | --- |
| `test_manual_purchase_failure_does_not_refund_unrelated_paid_order` | PASS |
| `test_repeated_fail_supply_is_idempotent` | PASS |
| `test_fail_supply_on_linked_unpaid_order_does_not_refund` | PASS |
| `test_manual_purchase_reserved_to_order_cannot_be_failed` | PASS |
| `test_manual_purchase_failure_reverses_only_its_own_inventory` | PASS |
| Existing `test_failed_supply_refunds_paid_supplied_order` | PASS |
| Existing `test_multi_quantity_offer_gets_one_purchase_per_order` (linked paid order refunded; other order untouched) | PASS |

CB-09:

| Test | Result |
| --- | --- |
| `test_three_copy_purchase_creates_three_traceable_items` | PASS |
| `test_selling_one_copy_leaves_two_available_and_posts_cogs` | PASS |
| `test_same_copy_cannot_be_allocated_to_two_orders` | PASS |
| `test_cancelling_unpaid_order_releases_reserved_copy` | PASS |
| `test_damaged_inventory_cannot_be_sold` | PASS |
| `test_fail_supply_cannot_reverse_sold_inventory` | PASS |
| `test_inventory_migration_expands_legacy_multi_copy_purchase_idempotently` | PASS |
| `test_inventory_migration_backfills_order_allocation` | PASS |
| `test_order_linked_multi_copy_purchase_splits_one_cogs_copy_from_stock` | PASS |
| `test_two_concurrent_orders_cannot_allocate_same_copy` | **SKIP — PostgreSQL required** |
| Existing `test_manual_purchase_and_receipt_creates_inventory` (updated for per-copy rows) | PASS |

The deterministic SQLite tests prove that only one order receives the single
copy and the second falls back to a supplier purchase. True simultaneous
row-lock behavior is not claimed as tested on SQLite.

## 6. Full test and quality results

Commands run from `C:\path\to\project\Compusbook`:

| Command | Result |
| --- | --- |
| `python -m pytest -q` | **219 passed, 1 skipped in 13.69s** |
| `python -m ruff check .` | **All checks passed** |
| `python manage.py check --settings=config.settings.test` | **0 issues** |
| `python manage.py makemigrations --check --dry-run --settings=config.settings.test` | **No changes detected** |
| `python manage.py spectacular --file docs/openapi.yaml --settings=config.settings.test` | **Exit 0; schema regenerated** |

The single skip is the PostgreSQL-only real row-lock concurrency test.

## 7. Financial and security controls checked

CB-08 controls:

- Only `purchase.order_id` can select a customer order; no offer, recency,
  amount or status fallback exists.
- `order_id=NULL` manual failure changes only that purchase, its own items,
  its own supplier journal entry/reversal and audit data.
- A repeated failure returns immediately after the first `FAILED_SUPPLY` state,
  so no second refund or reversal can be produced.
- A linked order is refunded only when it has a verified/partially refunded
  payment. An unpaid linked order produces no refund.
- The operation is inside one database transaction; a failure rolls back the
  purchase status and financial changes together.
- Other orders that share an offer are never selected by the failure path.

CB-09 controls:

- One row per physical copy, each with purchase, copy number and per-copy cost.
- Stock is checked before supplier sourcing at offer acceptance and again at
  payment; an order with a reserved/sold copy never creates a second purchase.
- Allocation uses `select_for_update`; an existing purchase blocks a second
  allocation; the per-purchase/copy unique constraint protects data integrity.
- Reservation is released only for `RESERVED` rows belonging to the order.
  `SOLD` and `DAMAGED` rows cannot become sellable.
- Delivery rejects `DAMAGED`; it sells only the order's allocated/legacy copy.
- A stock sale posts `Dr SUPPLIED_COGS / Cr INVENTORY` once per inventory item.
  Order-linked purchase copies do not post a second COGS.
- Direct costs remain expensed at receipt, so total recognized cost for a sold
  stock copy is unit cost (transfer) + direct cost (already expensed), with no
  duplicate.
- Failure of a purchase with sold stock is rejected; a manual purchase whose
  copy is actively reserved is rejected until the allocation is resolved.
- Ledger entries remain append-only; reversals are separate idempotent entries.
- No supplier payable is duplicated by stock use: the payable was recorded once
  at purchase receipt.
- The API change is additive/read-only: new inventory fields and filters do not
  remove or rename existing fields.

No production credentials, real payment/refund/SMS calls, or secrets were used.
All provider interactions in tests are the existing sandbox/disabled paths.

## 8. PostgreSQL status

**SKIPPED.** `psql` and Docker are not available in the environment. Therefore:

- The migration was not executed against real PostgreSQL.
- PostgreSQL row-lock behavior under true concurrency was not executed.
- PostgreSQL partial unique constraints were not independently verified.
- Database append-only trigger/privilege scripts remain design artifacts, not
  executed controls.

The SQLite tests and migration checks are not a substitute for PostgreSQL
verification.

## 9. Remaining issues / review notes

- The true concurrent-reservation test remains skipped until a PostgreSQL
  environment exists. Run the concurrency-marked tests with `TEST_DB=postgres`.
- Legacy order-linked purchases with quantity greater than 1 (not produced by
  the application) may need a manual ledger adjustment because append-only
  history cannot be rewritten; the migration only expands inventory rows.
- A refund of an order-linked purchase after receipt releases its physical copy
  to stock without reversing the already-recognized COGS. This is deliberate:
  the unit cost remains recognized once, and a later sale of that copy does not
  post COGS again. This should be reviewed with the accounting owner if
  refund-after-receipt becomes a common flow.
- Post-completion refunds do not return the physical copy to inventory; the
  book is treated as already delivered. Dispute/return handling remains out of
  scope.
- No real supplier, payment, refund, settlement, SMS or production integration
  was exercised.

## 10. Review/staging verdict

**Ready for code review and staging validation, with PostgreSQL checks still
required before production.**

The CB-08 defect is removed at the query level and covered by isolation and
idempotency tests. CB-09 now has per-copy inventory, stock-first SUPPLIED
fulfillment, atomic reservation/release/sale paths, COGS consistency and a
data-preserving migration. The remaining gate is a real PostgreSQL run of
migrations and concurrency tests; SQLite results must not be presented as
PostgreSQL PASS.

Final ZIP SHA-256 is computed after this report is packaged and reported in the
delivery message.

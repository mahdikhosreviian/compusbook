# CB-10 Remediation Report

Date: 2026-12-07

Scope: only CB-10 (a SUPPLIED order must not complete without a physically
received, valid inventory copy allocated to that order), plus the minimum
dependencies, tests and documentation required to prove it. No production or
real database was touched, no real payment/refund/SMS was sent, and no commit or
push was made.

## 1. Exact root cause

`apps/orders/services.py::mark_order_paid` moved a SUPPLIED order directly to
`READY_FOR_HANDOVER` immediately after payment, before sourcing was resolved.
`apps/sourcing/services.py::source_paid_supplied_order` then either reserved an
existing stock copy or created a `SupplierPurchase` in `ORDERED` status. An
`ORDERED` purchase has no `InventoryItem`; the book had not been physically
received, but the order was already presented as ready for handover.

`apps/deliveries/services.py::confirm_in_person_delivery` treated inventory as
optional:

- it looked for an allocated item, then for a legacy item linked through
  `purchase.order_id`;
- if neither existed, it still created `DeliveryConfirmation`, transitioned the
  order to `COMPLETED`, and returned success;
- only when an item happened to exist did it mark it `SOLD` and post COGS.

That is the CB-10 defect: a SUPPLIED order with no physical copy, or with a
purchase that was only `ORDERED`, could become `COMPLETED` with no COGS and
could enter the post-completion/settlement-eligibility state.

Additional related gaps found during inspection:

1. `mark_purchase_received` marked a purchase `RECEIVED` and posted its ledger
   entry even when the linked offer had no `book_edition`, producing no
   `InventoryItem` at all.
2. `reserve_inventory_for_order` selected any `AVAILABLE` item without checking
   whether its supplier purchase had actually been received.
3. Delivery had a legacy `purchase__order` fallback and a damaged-copy
   auto-replacement path. Both weakened the rule that delivery must use the
   physical copy explicitly allocated to that order.

## 2. Proposed fix

1. Define one sourcing predicate for a deliverable copy: it must be explicitly
   allocated to the order, be `RESERVED`, belong to the same `BookEdition` as
   the order's sourcing offer, and — when linked to a supplier purchase — that
   purchase must be `RECEIVED` with `received_at` set.
2. Make `confirm_in_person_delivery` fail closed for every SUPPLIED order unless
   that predicate is satisfied. Validate before creating any delivery record,
   status event, ledger entry or COGS entry. Remove the legacy fallback and the
   automatic replacement of a damaged copy.
3. Keep C2C delivery behaviour unchanged: C2C has no `InventoryItem` requirement
   and uses the existing buyer-only completion path.
4. Do not mark a SUPPLIED order `READY_FOR_HANDOVER` merely because payment
   succeeded. After payment it becomes `PAID` until a deliverable copy exists.
   Receiving the order-linked purchase creates the copy, allocates it and then
   transitions the order to `READY_FOR_HANDOVER` atomically.
5. Reject receipt of a purchase that cannot produce inventory (no linked
   `book_edition`), and verify one inventory row per purchased copy before
   committing receipt.
6. Only allow reservation of inventory whose supplier purchase is actually
   `RECEIVED` (or standalone/legacy inventory with no purchase row).
7. Keep operations inside existing transactions and row locks. The order is
   locked first for delivery, the allocated item is locked, and the delivery,
   status change, item sale and COGS posting commit or roll back together.

No model field change, API contract change or database migration was required.

## 3. Implementation

### Service changes

`apps/sourcing/services.py`:

- Added `_inventory_item_has_valid_receipt`,
  `_allocated_inventory_items_for_order`, `deliverable_inventory_item_for_order`
  and `require_deliverable_inventory_item_for_order`.
- Deliverability requires explicit allocation to the order, `RESERVED` status,
  the same `BookEdition` as the sourcing offer, and a physically received
  purchase (`RECEIVED` plus `received_at`) when the item is purchase-linked.
- `reserve_inventory_for_order` now only reserves standalone inventory or
  inventory whose purchase is `RECEIVED` with `received_at`. An existing
  allocation with an unreceived purchase or another edition is rejected rather
  than silently reused.
- `mark_purchase_received` now:
  - rejects an offer with no `book_edition` before changing state or posting;
  - locks the linked order before the receipt transition;
  - creates/verifies one `InventoryItem` per purchased copy;
  - posts the supplier entry only after inventory creation succeeds;
  - moves a linked `PAID` order to `READY_FOR_HANDOVER` only when the resulting
    copy passes deliverability validation;
  - keeps all of these steps in one transaction.

`apps/deliveries/services.py`:

- For `Order.Kind.SUPPLIED`, calls
  `require_deliverable_inventory_item_for_order(..., for_update=True)` before
  creating `DeliveryConfirmation` or changing order status.
- Removed the legacy `purchase__order` fallback and damaged-copy auto-replacement.
- After validation, marks exactly that allocated copy `SOLD` and posts stock COGS
  once. Order-linked purchases already recognized their unit cost at receipt, so
  no second COGS entry is created.
- C2C orders keep the existing buyer-only path and need no inventory row.
- CB-10 lock queries use `select_for_update(of=("self",))` where a nullable
  `select_related` join is present, so PostgreSQL locks the intended order or
  inventory row rather than failing on the nullable side of an outer join.

`apps/orders/services.py`:

- `mark_order_paid` posts the payment transition and then:
  - C2C: unchanged, moves directly to `READY_FOR_HANDOVER`;
  - SUPPLIED: calls `source_paid_supplied_order`; the order moves to
    `READY_FOR_HANDOVER` only if a valid allocated copy already exists.
    Otherwise it stays `PAID` pending explicit physical receipt.
- The buyer notification reflects whether the order is actually ready.

### Model changes

None.

### Migration

None. `makemigrations --check --dry-run` reports no changes.

### API changes

None. No endpoint request/response field or route changed, so `docs/openapi.yaml`
was not regenerated for CB-10.

## 4. Tests added

Fourteen CB-10 tests were added in `tests/test_sourcing.py`:

1. `test_supplied_delivery_without_inventory_fails_closed` — no copy means
   `inventory_unavailable`; no delivery record, completion or ledger entry.
2. `test_ordered_purchase_alone_is_not_deliverable` — payment leaves the order
   `PAID`; even a forced `READY` state rejects an `ORDERED` purchase with
   `purchase_not_received`.
3. `test_unreceived_purchase_cannot_create_deliverable_inventory` — the
   deliverability helper returns no copy, reservation does not fall back, and no
   inventory row exists.
4. `test_receipt_creates_allocated_reserved_inventory` — explicit receipt creates
   the `RESERVED` copy, links it to the order, sets timestamps and posts the
   supplier entry.
5. `test_receipt_allocates_each_order_its_own_copy` — two paid orders on one
   offer receive distinct copies; delivering one leaves the other reserved.
6. `test_supplied_order_delivery_after_readiness_completes` — the normal
   receipt → ready → buyer confirmation path completes the order and posts no
   duplicate COGS.
7. `test_buyer_confirmation_uses_the_allocated_copy` — the exact copy created by
   receipt is sold and recorded in the delivery audit.
8. `test_supplied_delivery_rejects_damaged_copy` — `inventory_damaged`; no
   delivery, status change or ledger entry.
9. `test_supplied_delivery_rejects_sold_copy` — `inventory_sold`; same fail-closed
   assertions.
10. `test_supplied_delivery_rejects_another_orders_copy` — another order's
    reserved copy is never borrowed to fulfil the order.
11. `test_repeated_supplied_confirmation_has_no_duplicate_financial_entries` —
    the second confirmation is idempotent: one delivery, one completion event,
    unchanged journal entries, one supplier entry and no duplicate stock COGS.
12. `test_c2c_delivery_regression_needs_no_inventory` — C2C still completes
    without any `InventoryItem`.
13. `test_receipt_failure_leaves_order_paid_and_not_completed` — a purchase with
    no linked edition cannot be received; the order remains `PAID`, with no
    inventory, supplier ledger entry or delivery.
14. `test_cancellation_after_receipt_releases_allocated_copy` — cancellation
    after receipt refunds the order and returns only that reserved copy to
    `AVAILABLE` with no allocation.

Existing expectations were updated for the corrected readiness semantics:
`test_paid_supplied_order_creates_supplier_purchase`,
`test_multi_quantity_offer_gets_one_purchase_per_order`,
`test_manual_purchase_failure_does_not_refund_unrelated_paid_order`,
`test_damaged_inventory_cannot_be_sold` and
`test_manual_purchase_failure_reverses_only_its_own_inventory`.

## 5. Full test and quality results

Recorded on SQLite (`config.settings.test`):

```
233 passed, 1 skipped in 16.15s
```

The only skip is `test_two_concurrent_orders_cannot_allocate_same_copy`,
guarded by `connection.vendor == "postgresql"`.

Quality gates:

| Gate | Result |
| --- | --- |
| `pytest -q` | PASS on SQLite — 233 passed, 1 skipped |
| `ruff check .` | PASS — All checks passed |
| `manage.py check` | PASS — 0 issues |
| `makemigrations --check --dry-run` | PASS — No changes detected |
| `tests/test_sourcing.py` | PASS — 43 passed, 1 PostgreSQL-only skip |
| OpenAPI regeneration | NOT NEEDED — no API surface change |
| PostgreSQL/concurrency | SKIP — no PostgreSQL server or Docker |

## 6. PostgreSQL status

PostgreSQL and true concurrent transaction execution were **not run**.
`psql`, `postgres` and `docker` are not available in the delivery environment.
The following therefore remain unverified and are reported as SKIP, not PASS:

- PostgreSQL migrations and partial unique constraints;
- `select_for_update` behavior under concurrent delivery/receipt requests;
- the PostgreSQL-only row-lock allocation test;
- database-level append-only triggers/grants
  (`scripts/postgres_append_only.sql`).

The service code uses transactions and `select_for_update` in a consistent
order (order → allocated item for delivery; purchase → order → item for receipt),
but this is a design claim until it is executed against PostgreSQL.

## 7. Remaining issues

1. PostgreSQL concurrency and constraint verification is still outstanding; the
   SQLite suite cannot prove real row-lock behavior.
2. A paid SUPPLIED order with no stock remains `PAID` until an administrator
   explicitly receives the linked purchase. There is no automatic supplier SLA
   escalation; the existing cancellation/failure/refund paths remain the manual
   resolution tools.
3. A damaged allocated copy is not automatically replaced at delivery time by
   design. An operator must resolve it through cancellation/refund or a
   corrective supply process.
4. Receipt retries after a successful receipt are rejected as an invalid state
   transition. They create no duplicate inventory or ledger side effects, but a
   caller retry receives a conflict rather than the existing purchase.
5. Cancellation after physical receipt returns the copy to `AVAILABLE` while the
   supplier purchase remains `RECEIVED` and its cost remains in the ledger. That
   is intentional inventory/accounting behavior; physical stock handling is an
   operational responsibility.
6. No real supplier, payment, refund, payout or SMS provider was exercised.
7. No production deployment, load test, security scan or frontend integration
   was performed.

## 8. Review/staging verdict

CB-10 is **closed at the application-service level on SQLite**. The prior path
that completed a SUPPLIED order without a physically received allocated copy is
gone; all fourteen required regression scenarios pass, and the full suite reports
233 passed with only the documented PostgreSQL concurrency skip. `ruff`,
Django checks and migration checks are clean.

This is a **conditional staging candidate**, not a production-ready or
PostgreSQL-verified delivery. Promotion to staging must retain the explicit
PostgreSQL gate (migrations, row-lock concurrency, constraints and append-only
triggers) and the operational control that an administrator performs physical
receipt before handover. The skipped PostgreSQL test must not be reported as a
pass.

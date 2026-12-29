# CampusBook ERD

The authoritative field-by-field reference is
[`data-dictionary.md`](data-dictionary.md), generated from Django model
introspection. This document shows the main relationships and ownership rules.

Status: implemented locally; no production database was provisioned.

## 1. Identity and catalog

```mermaid
erDiagram
    USER ||--o| STUDENT_PROFILE : has
    UNIVERSITY ||--o{ STUDENT_PROFILE : enrolls
    STUDENT_PROFILE ||--o{ STUDENT_DOCUMENT : uploads
    STUDENT_PROFILE ||--o{ STUDENT_VERIFICATION_REQUEST : submits
    USER ||--o{ OTP_CODE : receives
    CATEGORY ||--o{ BOOK : classifies
    BOOK ||--o{ BOOK_EDITION : has
    BOOK_EDITION ||--o{ LISTING : offered_as
    USER ||--o{ LISTING : sells
    LISTING ||--o{ LISTING_IMAGE : has
    USER ||--o{ LISTING_REPORT : reports
    LISTING ||--o{ LISTING_REPORT : receives
```

- `User` is phone-first (`phone` is the unique login identifier); staff status is
  the only admin role in this MVP.
- `StudentProfile.verification_status` is the gate for selling, buying and bank
  account registration.
- Verification documents are stored through private storage.

## 2. Orders and C2C reservation

```mermaid
erDiagram
    USER ||--o{ ORDER : buys
    USER ||--o{ ORDER : sells
    LISTING ||--o| ORDER : source_of
    SOURCING_OFFER ||--o| ORDER : source_of
    ORDER ||--|| ORDER_ITEM : contains
    ORDER ||--o{ ORDER_STATUS_EVENT : records
    ORDER ||--o{ CANCELLATION_REQUEST : receives
    LISTING ||--o{ LISTING_RESERVATION : reserved_by
    ORDER ||--o| LISTING_RESERVATION : holds
    ORDER ||--|| COMMISSION_SNAPSHOT : snapshots
```

- C2C order: `listing` and `seller` are set, `sourcing_offer` is null.
- SUPPLIED order: `sourcing_offer` is set, `listing` and `seller` are null.
- `OrderItem.quantity` is constrained to `1` in the MVP.
- `OrderStatusEvent` is append-only.
- `CommissionSnapshot` is immutable and stores rate, base, minimum and amount.

## 3. Payments, refunds and disputes

```mermaid
erDiagram
    ORDER ||--o{ PAYMENT : attempts
    PAYMENT ||--o{ PAYMENT_EVENT : records
    PAYMENT ||--o{ REFUND : refunds
    ORDER ||--o{ REFUND : has
    ORDER ||--o{ DISPUTE : raises
    DISPUTE ||--o{ DISPUTE_ACTION : records
    REFUND ||--o{ DISPUTE : resolves_with
```

- At most one active (`INITIATED`/`INITIATION_UNKNOWN`/`PENDING`) payment per
  order.
- A provider transaction id can be used by only one payment.
- Refunds are `ORIGINAL_PAYMENT` only in the MVP. `STORE_CREDIT` exists in the
  enum but cannot reach a completed state.
- At most one open/under-review dispute per order.
- Refund and dispute rows are retained permanently; audit actions are
  append-only.

## 4. Ledger

```mermaid
erDiagram
    LEDGER_ACCOUNT ||--o{ LEDGER_LINE : posts
    JOURNAL_ENTRY ||--o{ LEDGER_LINE : contains
    PAYMENT ||--o{ JOURNAL_ENTRY : capture_reference
    REFUND ||--o| JOURNAL_ENTRY : reversal_reference
    SELLER_PAYOUT ||--o| JOURNAL_ENTRY : payout_reference
```

`JournalEntry` and `LedgerLine` are append-only. References are logical
(`reference_type` + `reference_id`), not hard foreign keys, so a journal can
reference different financial object types without schema changes.

## 5. Bank accounts, settlement and reconciliation

```mermaid
erDiagram
    USER ||--o{ SELLER_PAYOUT_ACCOUNT : owns
    SELLER_PAYOUT_ACCOUNT ||--o{ BANK_VERIFICATION_ATTEMPT : verifies
    SELLER_PAYOUT_ACCOUNT ||--o{ PAYOUT_VERIFICATION_EVENT : records
    SETTLEMENT_BATCH ||--o{ SELLER_PAYOUT : groups
    ORDER ||--o| SELLER_PAYOUT : paid_by
    SELLER_PAYOUT_ACCOUNT ||--o{ SELLER_PAYOUT : destination
    ORDER ||--o{ SETTLEMENT_HOLD : blocked_by
    SELLER_PAYOUT ||--o{ PAYOUT_EVENT : records
    RECONCILIATION_BATCH ||--o{ EXTERNAL_TRANSACTION : imports
    RECONCILIATION_BATCH ||--o{ RECONCILIATION_ITEM : matches
    RECONCILIATION_BATCH ||--o{ FINANCIAL_DISCREPANCY : raises
    FINANCIAL_DISCREPANCY ||--o{ DISCREPANCY_ACTION : records
    FINANCIAL_DISCREPANCY ||--o| SETTLEMENT_HOLD : blocks
```

- A seller can have many IBAN rows but only one `is_default=True`; a default row
  must be `VERIFIED`.
- `SellerPayout` snapshots holder name, masked IBAN and bank name. Later IBAN
  changes never rewrite historical payouts.
- One payout per order (`UniqueConstraint(order)`).
- A reconciliation discrepancy can create one active hold per source
  (`source_type` + `source_id`).

## 6. Sourcing and supplied orders

```mermaid
erDiagram
    USER ||--o{ BOOK_REQUEST : requests
    BOOK_REQUEST ||--o{ SOURCING_OFFER : receives
    SUPPLIER ||--o{ SOURCING_OFFER : quotes
    SUPPLIER ||--o{ SUPPLIER_PURCHASE : fulfills
    SOURCING_OFFER ||--o{ SUPPLIER_PURCHASE : purchased_by
    ORDER ||--o| SUPPLIER_PURCHASE : fulfilled_by
    SUPPLIER_PURCHASE ||--o{ INVENTORY_ITEM : produces
    ORDER ||--o{ INVENTORY_ITEM : reserves_or_buys
    BOOK_EDITION ||--o{ INVENTORY_ITEM : stocks
```

- An accepted offer creates a SUPPLIED order; paying it creates one
  order-linked supplier purchase only when no sellable stock exists.
  Multi-quantity offers therefore have many orders, one purchase per paid
  order that actually needs supplier sourcing.
- Manual/stock purchases have no order link. Each physical copy is a separate
  `InventoryItem` with `copy_number`, per-copy cost and its own status.
- An order reservation is explicit on `InventoryItem.allocated_order`; one row
  can therefore point to at most one active order and row locks prevent two
  orders from taking the same copy.
- Receipt reserves a copy for the linked order only when that order is still
  live. A late receipt for a cancelled, refunded, expired, completed or unpaid
  order creates `AVAILABLE` stock with `allocated_order = NULL`; it stays free
  until a later order reserves it through the normal path.
  `InventoryItem.cost_recognized_at_receipt` records whether that copy's unit
  cost was already expensed at receipt, so sale COGS is posted at most once.
- Supply failure reverses that purchase's ledger entry, damages only its own
  copies and can trigger a full refund only through the explicit
  `SupplierPurchase.order` link. A manual purchase never refunds an order. The
  provider-disabled path leaves the refund `ADMIN_APPROVED` rather than claiming
  money movement.
- Inventory is an internal record only; there is no real supplier integration.

## 7. Notifications and audit

```mermaid
erDiagram
    USER ||--o{ NOTIFICATION : receives
    USER ||--o{ AUDIT_LOG : acts
```

`AuditLog` stores actor, action, entity type/id, metadata, IP and user agent. It
is append-only. Notifications are in-app only; no real SMS/email delivery is
enabled by default.

## 8. Referential and immutability rules

- Financial and event tables use `PROTECT` or append-only behavior; no cascade
  deletes for financial history.
- `ImmutableModel` blocks instance and queryset updates/deletes at the
  application level.
- `scripts/postgres_append_only.sql` adds database triggers and revokes
  `UPDATE`/`DELETE`/`TRUNCATE` from the runtime role (see `security.md`). It is
  not applied by migrations and has not been executed in this delivery.
- UUID primary keys are used for orders, payments, refunds, disputes, payout and
  reconciliation records; catalog/listing/profile-style records use bigint keys.

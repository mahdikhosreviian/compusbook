# Accounting and Ledger

Status: internal double-entry bookkeeping is implemented and tested. It is
**not** a wallet, stored-value balance, escrow, or a substitute for statutory
accounting. No real provider settlement or bank movement was executed.

## 1. Purpose and scope

The ledger records CampusBook's internal financial position and obligations:

- cash/captures held at a payment provider (clearing),
- amounts owed to sellers,
- commission revenue,
- refunds and reversals,
- confirmed seller payouts.

Balances are derived from immutable journal lines. There is no mutable balance
column and no customer wallet.

## 2. Chart of accounts

Seeded by `apps/ledger/migrations/0002_seed_chart_of_accounts.py` and
`apps/ledger/migrations/0003_seed_supplier_accounts.py`:

| Code | Type | Use in current code |
| --- | --- | --- |
| `PROVIDER_CLEARING` | Asset | Debit on payment capture; credit on refund and confirmed seller payout |
| `BANK_CASH` | Asset | Reserved for a future bank-cash integration; not posted in MVP |
| `INVENTORY` | Asset | Debit when a manual/stock supplier purchase is received |
| `SELLER_PAYABLE` | Liability | Credit on capture (seller share); debit on refund and payout |
| `SUPPLIER_PAYABLE` | Liability | Credit when a supplier purchase is received; debited by the failure reversal |
| `CUSTOMER_REFUND_PAYABLE` | Liability | Reserved; refunds currently reverse capture directly |
| `COMMISSION_REVENUE` | Revenue | Credit on C2C capture; debit on C2C refund reversal |
| `SUPPLIED_SALES_REVENUE` | Revenue | Credit on SUPPLIED capture; debit on SUPPLIED refund |
| `SUPPLIED_COGS` | Expense | Debit when an order-linked supplier purchase is received |
| `SUPPLIED_DIRECT_COSTS` | Expense | Debit for direct costs on a received supplier purchase |
| `REFUND_ADJUSTMENT` | Expense | Reserved for future fee adjustments; not posted in MVP |
| `RETAINED_EARNINGS` | Equity | Reserved for period closing; not posted in MVP |

The presence of reserved accounts does not imply that the corresponding
business process is operational. Capture, refund, payout and supplier-purchase
receipt postings are currently produced.

## 3. Journal invariants

`post_journal_entry` enforces:

1. At least two lines.
2. Each line has exactly one positive side (debit > 0, credit = 0, or vice
   versa). Zero/zero and both-positive lines are rejected.
3. Total debits equal total credits.
4. Total value is greater than zero.
5. `(entry_type, reference_type, reference_id)` is unique. A retry with the
   **same payload** returns the existing entry. A retry with the same reference
   but a different description, metadata or line set raises
   `journal_reference_conflict`; it never silently reuses a mismatched entry.
6. Entries and lines are append-only (`ImmutableModel`). Instance `save()`/
   `delete()`, `QuerySet.update()`/`delete()`, `bulk_update()` and
   `bulk_create(update_conflicts=True)` are blocked in application code.
   `scripts/postgres_append_only.sql` installs triggers and revokes
   `UPDATE`/`DELETE`/`TRUNCATE` from the runtime role. It has **not** been
   executed in the delivery environment (no PostgreSQL server), so database-level
   enforcement remains unverified until run and checked with
   `scripts/postgres_append_only_verify.sql`.

Reversal is a new entry, never a mutation. `reverse_journal_entry` swaps debit
and credit for every line and requires a reason. It is idempotent per original
entry.

## 4. Payment capture

On a verified successful payment for an active order
(`apps/payments/services.py::_capture_ledger`):

### C2C

```
Dr PROVIDER_CLEARING      total_amount_rial
    Cr SELLER_PAYABLE     total − commission
    Cr COMMISSION_REVENUE commission snapshot amount
```

- `total = item_price + shipping`.
- Commission base excludes shipping and is fixed at 500 bps at order time.
- This entry is posted once per payment, with
  `entry_type=PAYMENT_CAPTURE`, `reference_type=PAYMENT`,
  `reference_id=<payment UUID>`.

### SUPPLIED

```
Dr PROVIDER_CLEARING      total_amount_rial
    Cr SUPPLIED_SALES_REVENUE total_amount_rial
```

- Zero marketplace commission.

### Supplier purchase receipt

When `mark_purchase_received` receives a purchase
(`apps/ledger/services.py::post_supplier_purchase_entry`):

```
Dr SUPPLIED_COGS or INVENTORY   unit_cost × copies
Dr SUPPLIED_DIRECT_COSTS        direct_cost × quantity
    Cr SUPPLIER_PAYABLE         (unit_cost + direct_cost) × quantity
```

- An order-linked purchase consumes exactly one copy only when that copy is
  actually allocated to a live order, so that copy's unit cost is
  `SUPPLIED_COGS`. Any extra copies, and every copy received for an inactive
  order (cancelled, refunded, expired, completed or unpaid), are free stock and
  are debited to `INVENTORY`, so a multi-copy or late receipt cannot hide stock
  value in COGS.
- Manual/stock purchases are `INVENTORY` assets until sold.
- Direct costs are expensed separately. There is exactly one supplier-payable
  credit, so no component is posted twice.
- `(entry_type=SUPPLIER_PURCHASE, reference_type=SUPPLIER_PURCHASE,
  reference_id=<purchase id>)` makes receipt idempotent. The receipt caller
  passes the real number of allocated copies; the ledger never infers COGS
  merely from `purchase.order_id`.
- `fail_supply` reverses this exact entry, marks only that purchase's copies
  `DAMAGED`, and can refund only an explicitly linked order. It refuses to fail
  a purchase that already sold inventory, and refuses any purchase whose copy is
  actively reserved for another order.

### Stock inventory sale

When a manual/stock copy is delivered on a SUPPLIED order
(`apps/ledger/services.py::post_inventory_sale_cogs`):

```
Dr SUPPLIED_COGS   unit_cost
    Cr INVENTORY   unit_cost
```

- The reference is the inventory item, so the transfer is idempotent and a copy
  can never post COGS twice.
- Delivery additionally requires the order to be `READY_FOR_HANDOVER` and the
  exact allocated `RESERVED` copy to pass the sourcing deliverability check. A
  failed check posts no COGS and writes no delivery or completion record.
- Direct costs were already expensed at receipt; only the inventory-asset unit
  cost is transferred. Total cost recognized for the sold copy is therefore
  unit cost + direct cost, with no duplicate.
- `InventoryItem.cost_recognized_at_receipt` marks the single copy whose unit
  cost was already expensed to `SUPPLIED_COGS` at receipt. Such a copy never
  posts this sale entry. A late-receipt copy for an inactive order is created
  with the flag false, remains in `INVENTORY`, and posts this entry exactly once
  if a later valid reservation sells it.

### Late success

A late/orphan successful payment is **not** captured in the ledger because the
order was never in a payable state. The payment is marked `LATE_SUCCESS` and
handled manually or via an approved refund. This avoids creating a seller
obligation for an order that cannot be fulfilled.

## 5. Refund reversal

When a refund is confirmed by the provider and marked `COMPLETED`
(`apps/refunds/services.py::_reverse_capture_ledger`):

### C2C

A refund amount is allocated proportionally to the original capture:

```
commission_refund = (refund_amount × commission) // order_total
seller_refund     = refund_amount − commission_refund

Dr SELLER_PAYABLE      seller_refund
Dr COMMISSION_REVENUE  commission_refund
    Cr PROVIDER_CLEARING refund_amount
```

This is a proportional reversal, not a recomputation of the commission policy.
The original snapshot is preserved.

### SUPPLIED

```
Dr SUPPLIED_SALES_REVENUE refund_amount
    Cr PROVIDER_CLEARING   refund_amount
```

- A refund for a `LATE_SUCCESS` payment has no capture entry to reverse. The
  refund record still tracks the money, but no ledger reversal is invented.
- Refund completion requires provider success. A disabled provider leaves the
  refund `ADMIN_APPROVED` with no ledger entry.
- Cumulative refunds are capped at the captured amount by the payment
  `refunded_amount_rial` field and a database check.

## 6. Seller payout

On provider-confirmed payout (`apps/settlements/services.py::process_payout`):

```
Dr SELLER_PAYABLE      payout.amount_rial
    Cr PROVIDER_CLEARING payout.amount_rial
```

- `payout.amount_rial = item_price + shipping − commission`, floored at zero.
- The entry uses `entry_type=SELLER_PAYOUT`, `reference_type=SELLER_PAYOUT`,
  `reference_id=<payout UUID>`.
- `SellerPayout.status` becomes `PAID` only after the provider confirms and the
  journal entry is posted.
- A provider failure leaves the payout `FAILED`; a disabled provider fails
  closed and no ledger entry is posted.
- One payout per order is enforced by a unique constraint, preventing duplicate
  payable settlement.

## 7. What is deliberately absent

- No wallet balance, top-up, withdrawal, stored value, escrow account or
  customer credit ledger.
- No real bank cash account posting in the MVP (`BANK_CASH` is reserved).
- No supplier payment/disbursement posting; the payable is accrued but not
  settled to a supplier bank account.
- No tax, VAT, withholding or payroll accounting.
- No multi-currency support; currency is IRR.
- No period close, retained-earnings rollover or financial statement generation
  beyond the trial balance.

These are explicit limitations, not hidden features.

## 8. Reconciliation and ledger

Reconciliation does not mutate journal entries. It compares:

- provider payment references against `Payment.provider_transaction_id`,
- refund references against `Refund.provider_refund_id`,
- payout references against `SellerPayout.provider_reference`.

Discrepancies create settlement holds and audited actions. Resolving a
discrepancy never edits a journal line; corrections require a new, separately
approved financial record/reversal.

## 9. Trial balance

`GET /api/v1/admin/ledger/trial-balance/` returns each account's derived balance:

- Asset/Expense: `debit − credit`
- Liability/Equity/Revenue: `credit − debit`

The response includes `currency: "IRR"`, `total_debit_rial` and the account rows.
Because every entry is balanced, the sum of debit-side balances equals the sum of
credit-side balances in a consistent book. The response field
`total_debit_rial` is the sum of positive derived balances and is an
operational summary, not a statutory report.

## 10. Operational controls

- Only staff can read ledger endpoints.
- Journal entries include actor, reference, metadata and description.
- Audit logs record every posting with reference and total.
- Financial records are never deleted through the API.
- Backups and database-level append-only grants/triggers are required before
  production. The SQL is provided in `scripts/postgres_append_only.sql`, but it
  is not applied by migrations and was not executed in the delivery environment.
- Any manual correction must be documented, approved and posted as a new
  journal entry with a clear reason. Never update an existing line.

## 11. Known accounting gaps before production

1. Provider clearing must be reconciled to an actual provider statement daily.
2. Bank cash/settlement account postings must be defined once a real provider
   confirms actual bank credits.
3. Supplier payable settlement/disbursement is not automated.
4. Refund fee/adjustment handling (if any) needs approval.
5. Tax treatment and statutory reporting requirements need review by a qualified
   accountant.
6. PostgreSQL triggers/privileges must be executed and verified; application
   guards alone are not a database guarantee.

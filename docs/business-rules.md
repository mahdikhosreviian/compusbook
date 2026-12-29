# CampusBook Business Rules

This file records the rules enforced by the backend. Code references point to
the service that owns each rule. Financial rules are deliberately conservative:
when a provider or decision is missing, the operation fails closed.

## 1. Identity, accounts and verification

1. Authentication is phone-first. `phone` is the unique login identifier and is
   normalized before storage.
2. OTP codes are hashed, expire after `OTP_TTL_SECONDS` (default 300 seconds),
   have a maximum attempt count (default 5), a resend cooldown (default 60
   seconds) and an hourly cap (default 5). The attempt counter is persisted even
   when verification fails.
3. OTP plaintext is never logged. The console SMS provider is a local/test stub
   and does not print the code. In the test profile only,
   `OTP_DEBUG_RETURN_CODE=True` exposes the code in the API response for
   local/test only; production hard-disables it.
4. The SMS provider call happens **after** the OTP row is committed, outside the
   database transaction. A provider failure consumes the newly issued code,
   records an audit event and returns a delivery error; a valid code is not left
   behind for an SMS that was never sent.
5. JWT access/refresh tokens are issued only after a successful OTP flow.
   Refresh rotation and blacklisting are enabled.
6. A user becomes a verified student only through an admin decision on a
   `StudentVerificationRequest`. The decision updates
   `StudentProfile.verification_status` to `VERIFIED` or `REJECTED` and is
   audited.
7. Verified-student status is required to create listings, place C2C orders,
   accept sourcing offers and register a payout account. Staff bypass this check
   for operational actions, not for C2C buying/selling.
8. Verification documents are private. They are not served from the public media
   URL.

## 2. Catalog and listings

1. A listing is one physical copy of a `BookEdition`, owned by one seller.
2. Listing prices are positive integers in rial.
3. A listing can be `DRAFT`, `ACTIVE`, `RESERVED`, `SOLD`, `UNAVAILABLE` or
   `REMOVED`.
4. Only `ACTIVE` listings can be ordered. A seller cannot buy their own listing.
5. At most five active images are allowed per listing; only one active primary
   image may exist.
6. Listing reports have one open report per reporter per listing. Reporting does
   not automatically remove a listing; an admin decides.
7. Image upload validates size, extension and image content. File names are
   randomized and sanitized.

## 3. Reservations and C2C order creation

1. Creating a C2C order reserves the listing for **24 hours by default**. The
   value is configurable through `BOOK_RESERVATION_HOURS` between 1 and 168
   hours; the default and product decision is exactly 24.
2. Order creation locks the listing row, checks that the listing is active, that
   the seller is verified and that no active reservation already exists.
3. The order stores `item_price_rial`, `shipping_fee_rial` and
   `total_amount_rial = item_price + shipping`. Shipping is currently zero for
   C2C in-person handover; the schema supports a nonzero value.
4. The commission snapshot is written in the same transaction as the order. A
   later settings change never alters an existing order.
5. Expiry runs under locks across order → listing → reservation. If any payment
   for the order is verified/refunded, the reservation is **not** released.
6. An expired reservation returns the listing to `ACTIVE` only if it is still
   `RESERVED` for that order. The order becomes `EXPIRED`.
7. Expiry never revives an order. A payment that arrives after expiry is
   handled as `LATE_SUCCESS` (see §5).
8. Buyers may cancel an unpaid `AWAITING_PAYMENT` order immediately. This
   cancels active payment attempts and releases the reservation.

## 4. Commission

1. C2C commission is **500 basis points = 5%**, fixed for the MVP.
2. Commission base is **item price only**. Shipping is excluded.
3. Calculation is integer arithmetic with floor division:
   `amount = (base_rial * rate_bps) // 10000`.
4. Minimum commission is **not decided** and remains `NULL`. No minimum fee is
   applied or inferred. The settings service rejects any non-null value.
5. SUPPLIED orders have zero marketplace commission.
6. The rate, base, minimum and computed amount are snapshotted per order and are
   immutable.
7. The settings API rejects any C2C rate other than 500 bps and any minimum
   commission value. The fixed guards exist in
   `apps/administration/services.py`.

Example: item price 1,000,000 rial, shipping 50,000 rial → commission
`1,000,000 × 500 / 10,000 = 50,000` rial. Seller payable before other
adjustments is `1,050,000 − 50,000 = 1,000,000` rial.

## 5. Payments and late success

1. Only the buyer can initiate payment for an order.
2. Payment initiation requires an `Idempotency-Key` header (8–128 characters)
   and is rejected if the order is not payable, the reservation/quote has
   expired, or an active payment already exists.
3. The provider is resolved **before** any payment row or money state is
   mutated. A disabled provider produces a business error; no `Payment` is
   created.
4. Initiation is staged: a committed `INITIATED` intent with a stable merchant
   reference is written first, then the external provider call runs with **no
   database transaction or row lock held**. Success finalizes the intent to
   `PENDING`; a definite provider rejection marks it `FAILED`; a timeout or
   unknown outcome marks it `INITIATION_UNKNOWN` for reconciliation.
5. A database failure after the provider accepted the request leaves the
   committed `INITIATED` intent in place and returns a reconciliation error. An
   early callback/verification may already have marked the payment `VERIFIED`;
   finalization never overwrites that decision.
6. Payment amounts must equal the order total. Currency is `IRR`.
7. A successful payment whose `initiated_by` user is not the order buyer is
   rejected **before** any order/ledger side effect (`payer_mismatch`). The
   branch is fail-closed, not a no-op.
8. Webhooks must carry a valid HMAC signature. The sandbox adapter additionally
   enforces a timestamp window. Invalid signatures are audited and rejected.
9. Webhook events are deduplicated by `(provider, provider_event_id)`. A
   duplicate event returns the existing payment as already processed.
10. Server-side verification is authoritative. A webhook alone does not mark an
    order paid unless verification succeeds.
11. A verified payment transitions the order to `PAID` and posts a balanced
    `PAYMENT_CAPTURE` journal entry. The same payment cannot be captured twice.
12. **Late/orphan success:** if the order is expired, cancelled, already
    completed, or otherwise outside the active payment window, the payment is
    marked `LATE_SUCCESS`, the order is not revived, administrators are notified,
    and an audit entry is written. Any refund for a late success has no capture
    journal to reverse and is handled as a separate financial case.
13. A duplicate successful payment for an already-paid order becomes
    `LATE_SUCCESS` and is flagged for manual refund/recovery.
14. Payment status and order status are independent state machines.

## 6. Refunds

1. Only `ORIGINAL_PAYMENT` refunds are enabled. `STORE_CREDIT` is rejected even
   if requested.
2. Refund methods and amounts are decided by an administrator. A buyer request
   creates `REQUESTED`; it does not move money.
3. A refund must reference exactly one successful payment and cannot exceed the
   remaining refundable amount
   (`payment.amount_rial − payment.refunded_amount_rial`).
4. Approval records the decision **before** the provider call
   (`ADMIN_APPROVED`). If the provider is disabled, the refund stays
   `ADMIN_APPROVED` and no success is claimed.
5. Provider failure marks `FAILED`; an admin may retry.
6. A completed refund updates the payment and order refund state and posts a
   reversal journal entry that splits the refund between seller payable,
   commission revenue and provider clearing (C2C), or supplied revenue (SUPPLIED).
7. Refunds are blocked if the seller payout for that order is already `PAID`.
   Such a case requires manual recovery/reconciliation; the system does not
   pretend the money is recoverable automatically.
8. After delivery confirmation (`COMPLETED`), a buyer refund request requires an
   exceptional dispute.
9. Cumulative refunds are capped at the payment amount; full refunds are
   idempotent via a deterministic key.
10. An approved cancellation or failed SUPPLIED supply can create an admin full
    refund. The same fail-closed provider rule applies.

## 7. Disputes

1. Buyer or seller may open a dispute with a defined reason (fraud, hidden
   defect, non-delivery, breach, other).
2. At most one open/under-review dispute per order.
3. Opening a dispute blocks settlement eligibility for the order.
4. Only an administrator can resolve a dispute. Resolution is audited and
   records an immutable action.
5. Dispute resolution does **not** move money. A refund is a separate audited
   decision.
6. Dispute actions are append-only and visible to the order parties and admins.

## 8. Delivery and completion

1. Only in-person handover is operational. Postal delivery is modeled but
   disabled.
2. Delivery confirmation is recorded **only by the buyer** for an order in
   `READY_FOR_HANDOVER`. The seller and administrators can view the delivery
   record but cannot confirm receipt on the buyer's behalf.
3. C2C becomes ready when payment is verified. A SUPPLIED order is ready only
   after a physically received inventory copy is explicitly allocated and
   reserved for that order (§12). Payment alone leaves a SUPPLIED order `PAID`.
4. For a SUPPLIED order, delivery first validates the exact allocated copy:
   it must be `RESERVED`, match the sourcing offer's `BookEdition`, and — when
   purchase-linked — have a `RECEIVED` purchase with `received_at` set. A missing
   copy, an `ORDERED`-only purchase, a `DAMAGED`/`SOLD` copy or another order's
   copy is rejected before any delivery record, status event, ledger or COGS
   entry is written. The validation and completion path is one transaction.
5. Buyer confirmation transitions the order to `COMPLETED`, timestamps
   `completed_at`, and starts settlement eligibility (subject to §9). The
   delivery/transaction timestamp is the settlement timing basis; there is no
   separate seller/admin completion step.
6. A confirmed handover is not reversible by editing history; corrections use
   disputes/refunds.

## 9. Settlement and payouts

1. Settlement runs in **daily** batches. “Daily” means eligibility is batched
   daily; it does not promise a same-day bank credit.
2. An order is eligible only if all of the following are true:
   - status is `COMPLETED`;
   - `paid_at` is set;
   - the order has a seller (C2C);
   - commission does not exceed order value;
   - no open/under-review dispute exists;
   - no active settlement hold exists;
   - the seller has a `VERIFIED` **default** bank account;
   - no payout exists for the order.
3. The seller amount is `item_price + shipping − commission`, floored at zero.
4. One payout per order. The payout stores destination snapshots.
5. Provider resolution happens before state changes. A disabled payout provider
   leaves the payout untouched (fail closed).
6. `PAID` is recorded only after provider confirmation and successful ledger
   posting. A provider error records `FAILED` honestly; it is not treated as
   paid.
7. A payout that becomes blocked after batching is moved to `ON_HOLD` and the
   hold reason is committed before the error is raised.
8. A batch can be finalized only when no payout is batched, processing, on hold
   or failed.
9. Holds are released only by an administrator with a required note; release is
   audited.
10. If a payout for an order was already paid, refunds are blocked pending
    manual recovery.

## 10. Bank accounts and verification

1. Only verified students can register payout accounts.
2. The account holder name must match the verified student full name after
   normalization (case/space/Arabic character normalization).
3. IBAN is normalized and validated. The plaintext is encrypted at rest with an
   environment/secret-managed key. Exact-match lookup uses a keyed HMAC
   fingerprint, not the ciphertext. Only one row per user+IBAN is allowed; API
   and admin output expose only a masked value.
4. Provider success is evidence, not approval. The account stays `PENDING`
   until an administrator approves it.
5. Provider errors/timeouts leave the account unverified and are recorded as
   immutable attempts. Provider adapters receive the decrypted IBAN only in
   memory.
6. Only a `VERIFIED` account can be set as default; only one default per user.
7. Replacing an IBAN immediately suspends the old verified account and clears
   its default flag. The new account must complete the full workflow.
8. Suspended accounts cannot be approved; they require separate reactivation.
9. Historical payouts keep their destination snapshot forever.

## 11. Reconciliation

1. Statement rows are imported per provider and batch date, up to 5,000 rows;
   CSV must be UTF-8 with required headers.
2. Imported `ExternalTransaction` rows are immutable.
3. Matching uses **exact provider transaction references only**. Amount
   proximity, phone numbers or free-text descriptions never attach an unknown
   payment to an order.
4. Unknown external payments/refunds/payouts produce discrepancies; they are
   never auto-attached.
5. Verified internal payments absent from the statement produce `MISSING`
   items and discrepancies.
6. Every discrepancy creates an active settlement hold where a seller/order can
   be identified.
7. Discrepancy transitions are explicit; terminal states require a note and
   release the linked hold with an audit action.
8. Dry-run analyzes rows without writing financial records.
9. Re-importing an already-known external reference is skipped; duplicates
   inside a single import raise a discrepancy.

## 12. Sourcing and SUPPLIED orders

1. A verified student can create a book request. Admin/supplier can create a
   time-bound sourcing offer with a sale price and supply cost.
2. An expired offer cannot be accepted; the expired status is committed before
   the error is raised.
3. Accepting an offer creates a SUPPLIED order in `AWAITING_PAYMENT` and a
   zero-commission snapshot. On payment, **one supplier purchase is created for
   that order** (unique order link), even when the offer has multiple units.
   Multi-quantity offers therefore produce distinct per-order fulfillment rows
   and cannot overwrite each other's quantity, inventory or failure state.
   Payment does not by itself make a SUPPLIED order `READY_FOR_HANDOVER`: it
   remains `PAID` until a physically received copy is allocated and deliverable.
   If valid stock was already allocated at acceptance, payment may move it
   directly to `READY_FOR_HANDOVER`.
4. Manual/stock purchases are separate rows with no order link. They may only be
   created when the request is not cancelled/expired.
5. Unpaid SUPPLIED orders expire at quote expiry; a later payment becomes
   `LATE_SUCCESS` and creates no supplier purchase.
6. Inventory is one row per physical copy (Model A). Receiving a purchase with
   quantity `n` creates `n` independently traceable `InventoryItem` rows, each
   with its copy number and per-copy landed cost. A copy stores its supplier
   purchase, condition, status and (when applicable) allocated order. Manual
   stock is distinguishable because its purchase has no order link.
7. Receiving a purchase is an explicit administrator action, not a consequence
   of creating or paying for it. A purchase whose offer has no linked
   `book_edition` cannot be received, because no physical inventory row can be
   produced. Receipt must create one `InventoryItem` per purchased copy and
   commits the purchase status, inventory rows and ledger entry atomically.
   A copy is reserved for the linked order only when that order is still live
   (`PAID`, `READY_FOR_HANDOVER`, `CANCELLATION_REVIEW`, `DISPUTED` or
   `REFUND_PENDING`) and does not already own a `RESERVED`/`SOLD` copy. A late
   receipt for an inactive order (`CANCELLED`, `REFUNDED`, `EXPIRED`,
   `COMPLETED`, or a not-yet-paid order) creates `AVAILABLE` stock with
   `allocated_order = NULL`; it is never assigned back to the inactive order and
   is never automatically given to another order. Such a copy can only be used
   later through the normal reservation path. Exactly one copy actually
   allocated to a live order is posted to `SUPPLIED_COGS`; every unallocated
   copy and all manual purchase copies debit `INVENTORY`. Direct costs debit
   `SUPPLIED_DIRECT_COSTS`. The single credit is `SUPPLIER_PAYABLE`. The supplier
   ledger posting is idempotent per purchase; a second receive action on an
   already received purchase is rejected. A linked `PAID` order moves to
   `READY_FOR_HANDOVER` only after the new copy passes deliverability
   validation. If receipt arrives during `CANCELLATION_REVIEW`, a later
   rejection of that cancellation moves the order to `READY_FOR_HANDOVER` only
   when the allocated copy is deliverable.
8. Accepting a SUPPLIED offer reserves an `AVAILABLE` copy of the same
   `BookEdition` when stock exists. Reservation only considers standalone
   inventory or inventory whose supplier purchase is `RECEIVED` with
   `received_at` set; an existing allocated copy must also have a valid receipt
   and matching edition. Payment never creates a supplier purchase for an order
   that already has a reserved/sold copy. Without stock, the existing per-order
   supplier purchase path is used. Unpaid cancellation/expiry, approved
   cancellation and full refund release only `RESERVED` copies back to
   `AVAILABLE`; `SOLD` and `DAMAGED` copies are never sellable again.
9. Delivering a stock copy requires the exact allocated copy to pass the
   deliverability check; the copy is then marked `SOLD` and posts `Dr
   SUPPLIED_COGS / Cr INVENTORY` once per item, unless that copy's unit cost was
   already recognized in `SUPPLIED_COGS` at receipt. A late-receipt copy that
   became free stock and was later reserved through the normal path still
   carries its unit cost in `INVENTORY`, so it posts the sale COGS exactly once.
   An order-linked purchase copy already expensed at receipt must not post a
   second COGS entry. A missing, unreceived, damaged, sold, mismatched or
   other-order copy fails closed before any delivery/status/ledger side effect.
10. Supply failure reverses that purchase's supplier entry, marks only that
    purchase's copies `DAMAGED`, and can create a full refund only when
    `SupplierPurchase.order` is explicitly set. Manual purchases (`order` NULL)
    never refund any order, even when they share an offer. A purchase that
    already sold inventory, or whose copy is reserved for another order, cannot
    be failed until the allocation is resolved.
11. A damaged allocated copy is not automatically replaced at delivery time.
    The order remains unresolved and an operator must use cancellation/refund
    or a corrective supply process explicitly.
12. Inventory is internal; there is no automated supplier or postal integration.

## 13. Settings and administration

1. Settings are validated and audited. Every change writes an immutable
   `SettingChangeLog`.
2. Allowed settings and defaults are listed in `apps/administration/services.py`.
3. `REAL_C2C_PAYMENT_ENABLED` and `REAL_PAYOUT_ENABLED` cannot be enabled unless
   an approved non-sandbox provider is configured.
4. `SMS_PROVIDER_ENABLED` cannot be enabled with a disabled/console provider.
5. `SETTLEMENT_FREQUENCY` is fixed to `DAILY` in the MVP.
6. Sensitive settings are marked and changes are audited.

## 14. Money and time conventions

- Currency: IRR only. All amounts are integer rial.
- All timestamps are stored UTC and returned ISO-8601 with timezone.
- Financial records are append-only. Corrections are reversals or new audited
  records, never edits.
- No endpoint accepts a client-supplied balance, commission, fee or payout
  amount as authoritative.

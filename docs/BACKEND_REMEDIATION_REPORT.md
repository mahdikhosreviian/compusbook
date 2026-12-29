# CampusBook Backend Remediation Report

Date: 2026-12-07

Status: remediation implemented and verified on the SQLite test profile. PostgreSQL
execution, real provider integration and production deployment remain **SKIP**
because the delivery environment has no PostgreSQL server, Docker runtime, or
approved external provider/SMS/bank/payout credentials.

## 1. Executive summary

The backend was remediated for findings CB-01 through CB-07 plus three related
control gaps: journal idempotency payload checking, OTP delivery outside a
database transaction, and sourcing request/offer concurrency.

The changes preserve the existing modular-monolith architecture and public API
shape. They are focused on correctness and fail-closed behavior:

- multi-quantity sourcing offers now allocate **one supplier purchase per paid
  order** and isolate supplier failure to that order;
- IBAN plaintext is encrypted at rest with a keyed HMAC lookup fingerprint,
  masked output, legacy fallback and a one-time migration command;
- supplier acquisition cost, direct cost, COGS/inventory and supplier payable are
  represented with one idempotent journal posting and a scoped reversal;
- payer mismatch now rejects the payment before any order or ledger side effect;
- payment initiation is staged, with the provider call outside database
  transactions and locks, stable merchant references, explicit unknown outcomes,
  early-callback protection, and reconcilable failure states;
- delivery docs and service rules are buyer-only for confirmation/completion and
  settlement timing;
- append-only records are guarded against instance and queryset mutation, with
  PostgreSQL trigger/privilege scripts supplied as a documented but **unexecuted**
  database control.

All 205 automated tests pass on SQLite. Ruff, Django system checks, migration
state, OpenAPI generation and the production `check --deploy` gate with synthetic
configuration pass. No production system, database, provider or money movement
was used.

## 2. Findings and remediation matrix

| ID | Finding | Remediation | Verification | Status |
| --- | --- | --- | --- | --- |
| CB-01 | Multi-quantity offer fulfillment was ambiguous | `SupplierPurchase` now has one nullable unique `order` link and an `offer` FK; one purchase is created per paid order; manual stock purchases stay unlinked; request->offer lock ordering and state re-checks cover cancellation/offer/accept races; failure only reverses the linked purchase and marks that inventory `DAMAGED` unless sold | Regression test with two paid orders on one offer, isolated failure, inventory states, ledger balances | PASS on SQLite; PostgreSQL concurrency SKIP |
| CB-02 | IBAN stored in plaintext | Fernet/MultiFernet encryption (`enc:v1:`) in `common/crypto.py`; keyed HMAC-SHA256 `iban_fingerprint` for exact lookup; masked API/admin output; legacy plaintext fallback; `encrypt_ibans` command with dry-run/rotation; production requires `IBAN_ENCRYPTION_KEY`; partial `save(update_fields=...)` persists encryption side effects | Encryption/at-rest, fingerprint, masking, serializer/API leak checks, legacy command, partial-save regression | PASS on SQLite; key-manager/DB encryption controls not provisioned |
| CB-03 | Supplier payable, acquisition, COGS and direct costs were not represented | Added `INVENTORY` and `SUPPLIED_DIRECT_COSTS` accounts and seed migration; receipt posts COGS for order-linked purchases or inventory for stock, direct costs separately, and one supplier-payable credit; posting is idempotent and failure reverses only that purchase | Balance, idempotency, manual inventory vs order COGS, scoped reversal | PASS on SQLite |
| CB-04 | Payer mismatch branch was a no-op | `apply_successful_payment` now raises `payer_mismatch` before transaction-id assignment, order transition, capture or ledger posting | Regression test asserts no order/ledger side effects and payment remains pending | PASS |
| CB-05 | External payment-provider initiation ran inside DB transactions/locks | Two/three-phase initiation: commit `INITIATED` intent and stable merchant reference, call provider with no transaction/lock, then finalize in a new transaction; timeout/network `OSError` -> `INITIATION_UNKNOWN`; definite rejection -> `FAILED`; early callback wins; post-provider DB failure leaves reconcilable intent; idempotent retry returns existing intent; active-status constraints include unknown | Outside-transaction test, timeout/retry, finalization failure/reconciliation, early callback, mismatch/payer tests | PASS in sandbox/SQLite; real-provider certification SKIP |
| CB-06 | Delivery docs contradicted buyer-only completion | Service and docs now state buyer-only confirmation, `completed_at`, settlement eligibility, no seller/admin completion step; API table corrected | Documentation review plus existing delivery tests | PASS |
| CB-07 | Append-only was only partially enforced | `ImmutableQuerySet`/`ImmutableManager` block `update()`, `delete()`, `bulk_update()` and `bulk_create(update_conflicts=True)`; instance `save()`/`delete()` guards retained; PostgreSQL trigger/revoke script and read-only verification script added | Application guard regression test | PASS at application layer; PostgreSQL execution/verification SKIP |
| Extra | Journal retry with same reference silently returned a different payload | `post_journal_entry` now compares description, metadata and full line payload; identical payload is idempotent, mismatch raises `journal_reference_conflict`; reversal remains idempotent per original entry | Split idempotency/conflict tests and reversal tests | PASS |
| Extra | OTP SMS call ran inside the OTP transaction | OTP row/intent commits first; SMS call runs after commit; failure consumes the code, audits `otp.delivery_failed` and raises `otp_delivery_failed` | Instrumented test confirms zero open transactions at provider call; consumed-code test | PASS |
| Extra | Sourcing cancellation/offer/accept/manual-purchase races | Consistent request->offer lock order and state re-checks prevent attaching offers/orders to cancelled requests and enforce one manual stock purchase per offer | Cancelled-request rejection and multi-order sourcing tests | PASS on SQLite; PostgreSQL concurrency SKIP |

## 3. Detailed changes

### 3.1 CB-01 - per-order supplier fulfillment

- `SupplierPurchase.order` is a nullable `OneToOneField` to `Order` with
  `PROTECT`; `SupplierPurchase.offer` is now a foreign key. The unique order link
  prevents duplicate fulfillment rows; multiple null order links remain valid for
  manual/stock purchases.
- `create_purchase_for_paid_order` uses `get_or_create(order=order, ...)` and
  verifies the linked offer. `mark_order_paid` creates the purchase only for
  SUPPLIED orders after the payment capture path is committed.
- Manual purchases are explicitly unlinked from orders and restricted to one per
  offer; they cannot be created for cancelled/expired requests.
- `mark_purchase_received` creates one inventory item per physical copy:
  `RESERVED` for the copy allocated to an order-linked purchase, `AVAILABLE` for
  stock. This was expanded to the per-copy model in CB-09; see
  `CB_08_CB_09_REMEDIATION_REPORT.md`. `fail_supply` changes the purchase to
  `FAILED_SUPPLY`, damages only its own copies, reverses only its supplier journal
  entry and can refund only an explicitly linked order. Buyer completion marks
  the allocated copy `SOLD`.
- Cancellation, offer creation, acceptance and manual purchase use the same
  request->offer lock order and re-check state inside the transaction.

### 3.2 CB-02 - IBAN encryption and lookup

- `common/crypto.py` centralizes encryption/decryption, keyed HMAC fingerprints
  and key-cache clearing. Ciphertext uses the `enc:v1:` prefix.
- `SellerPayoutAccount.iban` stores ciphertext; `iban_fingerprint` is the keyed
  lookup value. The unique constraint is `(user, iban_fingerprint)` where the
  fingerprint is non-empty. Legacy plaintext rows are supported during migration.
- `save()` encrypts plaintext and populates fingerprint/masked snapshot, including
  when the caller supplies `update_fields` for another field (for example an
  admin decision on a legacy row).
- API serializers/admin expose only `iban_masked`/`iban_masked_snapshot`; audit
  metadata is masked. Provider adapters decrypt only in memory.
- `python manage.py encrypt_ibans [--dry-run|--rotate]` migrates legacy rows and
  supports key rotation. It never prints plaintext.
- Production settings require `IBAN_ENCRYPTION_KEY`; optional
  `IBAN_ENCRYPTION_KEY_FALLBACKS` and `IBAN_HMAC_KEY` are documented in
  `.env.example`, `docs/security.md` and the deployment runbook. No key is stored
  in a migration or repository file.

### 3.3 CB-03 - supplier accounting

- Added `INVENTORY` (asset) and `SUPPLIED_DIRECT_COSTS` (expense) accounts via
  `ledger/0003_seed_supplier_accounts.py`.
- Receiving an order-linked purchase debits `SUPPLIED_COGS`; receiving a manual
  purchase debits `INVENTORY`. Direct costs debit `SUPPLIED_DIRECT_COSTS`. The
  single credit is `SUPPLIER_PAYABLE`, so acquisition cost and direct cost are
  not posted twice.
- The supplier posting key is
  `(SUPPLIER_PURCHASE, SUPPLIER_PURCHASE, <purchase id>)`. A retry returns the
  existing entry without a duplicate. `fail_supply` reverses that exact entry.
- SUPPLIED sales revenue remains recognized on payment capture and reversed on
  refund; COGS/direct costs are recognized at receipt and reversed on failure.

### 3.4 CB-04 - payer mismatch

`apply_successful_payment` checks `order.buyer_id == payment.initiated_by_id`
immediately after locking payment/order and before assigning a provider
transaction id, transitioning the order, capturing the ledger, or writing payment
success state. A mismatch raises `BusinessError(code="payer_mismatch")`. The
regression test confirms the order stays `AWAITING_PAYMENT`, the payment stays
`PENDING`, and no `PAYMENT_CAPTURE` journal exists.

### 3.5 CB-05 - staged payment initiation

- `initiate_payment` resolves a live provider first (fail closed), commits an
  `INITIATED` payment intent with a stable merchant reference and intent event,
  then calls the provider outside any transaction or row lock.
- Provider success is finalized in a separate transaction. If an early
  webhook/verification already moved the payment to `VERIFIED`, finalization does
  not overwrite it.
- `TimeoutError` and network `OSError` subclasses produce
  `INITIATION_UNKNOWN`; definite provider failures produce `FAILED`.
- A post-provider database failure leaves the committed `INITIATED` intent and
  returns `payment_initiation_unknown` for reconciliation.
- Idempotency retries return the existing payment and do not call the provider
  again. The sandbox provider uses the committed merchant reference so an early
  callback can locate the intent.
- Active-payment sets and the partial unique constraint include
  `INITIATION_UNKNOWN`; webhook failure handling can resolve unknown outcomes.
- Production provider modes remain disabled/fail-closed until approval.

### 3.6 CB-06 - delivery and settlement timing

- `confirm_in_person_delivery` is buyer-only and requires
  `READY_FOR_HANDOVER`.
- Buyer confirmation creates the delivery record, transitions the order to
  `COMPLETED`, sets `completed_at`, marks linked supplier inventory `SOLD`, and
  starts the daily settlement eligibility cycle.
- `business-rules.md`, `api.md`, `architecture.md` and the ERD now consistently
  state that sellers/admins can view but not confirm receipt, and that there is
  no separate seller/admin completion step.

### 3.7 CB-07 - append-only hardening

- Application layer: `ImmutableModel` instance `save()`/`delete()` guards, plus
  `ImmutableQuerySet.update()`, `delete()`, `bulk_update()` and
  `bulk_create(update_conflicts=True)` guards. `bulk_create` remains allowed for
  legitimate appends.
- Database layer: `scripts/postgres_append_only.sql` installs update/delete and
  truncate triggers and revokes `UPDATE`/`DELETE`/`TRUNCATE` from the runtime
  role on 13 immutable tables. `scripts/postgres_append_only_verify.sql` is a
  read-only privilege/trigger check.
- The SQL scripts were **not executed** in this delivery: no PostgreSQL server
  or Docker runtime exists here, so database enforcement is a documented control,
  not a verified production guarantee.

## 4. Migrations

| Migration | Purpose | Data compatibility |
| --- | --- | --- |
| `apps/bank_accounts/migrations/0002_remove_sellerpayoutaccount_uniq_user_iban_and_more.py` | Remove plaintext IBAN uniqueness; add `iban_fingerprint` and encrypted field size; add fingerprint partial unique constraint | Existing rows keep old values; `iban_fingerprint` starts blank; run `encrypt_ibans` after deploy |
| `apps/payments/migrations/0002_remove_payment_uniq_active_payment_per_order_and_more.py` | Add `INITIATION_UNKNOWN` status and include it in the active-payment partial unique constraint | Existing payments unchanged |
| `apps/sourcing/migrations/0002_supplierpurchase_order_alter_supplierpurchase_offer_and_more.py` | Add nullable unique `SupplierPurchase.order`, change `offer` from OneToOne to FK, add offer/status index | Existing one-purchase-per-offer rows remain valid with null order |
| `apps/ledger/migrations/0003_seed_supplier_accounts.py` | Seed `INVENTORY` and `SUPPLIED_DIRECT_COSTS` ledger accounts | Idempotent `get_or_create`; no key material |

No migration encrypts IBANs or contains encryption keys. The one-time encryption
operation is the management command described in section 3.2. No migration was
applied to any production or shared database.

## 5. Verification evidence

Environment: Windows, Python 3.13.9, Django 5.2.20, SQLite test database.

| Check | Command | Result |
| --- | --- | --- |
| Full test suite | `.venv\Scripts\python.exe -m pytest -q` | PASS - 205 passed in 9.28s |
| Lint | `.venv\Scripts\python.exe -m ruff check .` | PASS - All checks passed |
| Django system check | `manage.py check --settings=config.settings.test` | PASS - 0 issues |
| Migration state | `manage.py makemigrations --check --dry-run --settings=config.settings.test` | PASS - No changes detected |
| OpenAPI generation | `manage.py spectacular --file docs/openapi.yaml --settings=config.settings.test` | PASS - exit 0, no errors/warnings printed |
| Production deploy check | `manage.py check --deploy --settings=config.settings.production` with synthetic secret/host/DB/CSRF/IBAN env | PASS - 0 issues |
| PostgreSQL migrations/concurrency/append-only | not run | SKIP - no PostgreSQL server/Docker |
| Real payment/bank/payout/SMS integration | not run | SKIP - no approved provider credentials; sandbox only |

Test coverage by module:

| Module | Tests |
| --- | ---: |
| `tests/test_accounts.py` | 23 |
| `tests/test_api_surface.py` | 20 |
| `tests/test_bank_accounts.py` | 28 |
| `tests/test_ledger.py` | 18 |
| `tests/test_listings_orders.py` | 15 |
| `tests/test_payments.py` | 25 |
| `tests/test_reconciliation.py` | 24 |
| `tests/test_refunds_disputes.py` | 20 |
| `tests/test_settlements.py` | 16 |
| `tests/test_sourcing.py` | 16 |
| **Total** | **205** |

Key regression coverage added or updated:

- two paid orders on one multi-quantity offer produce two purchases; failing one
  leaves the other order, inventory and ledger postings intact;
- payment initiation observes no open transaction at the provider boundary;
- timeout/unknown, idempotent retry, early callback, finalization failure and
  payer mismatch;
- IBAN ciphertext/fingerprint/masking, legacy command and partial-save legacy
  rows;
- append-only instance/queryset conflicts and detailed journal payload mismatch;
- OTP provider failure consumes the code and leaves no open transaction;
- cancelled book requests cannot receive offers or acceptance;
- supplier receipt/reversal balance and idempotency.

## 6. Blockers and residual risks

1. **PostgreSQL not executed.** Migrations, partial unique constraints,
   `select_for_update` concurrency, and the append-only triggers/grants are
   designed for PostgreSQL but were not run. This report records them as SKIP,
   not PASS.
2. **No real providers.** Payment, bank-verification, payout and SMS adapters
   remain sandbox/console or disabled. Production mode fails closed. Provider
   certification, webhook contracts and refund/payout integration must be tested
   before go-live.
3. **Key management not provisioned.** `IBAN_ENCRYPTION_KEY`, fallback keys and
   `IBAN_HMAC_KEY` must come from a secret manager; losing all encryption keys
   makes existing ciphertext unrecoverable. The rotation procedure is documented
   but not rehearsed in a deployed environment.
4. **Production controls not exercised.** Backups/restore, TLS/proxy, Celery
   worker/beat, monitoring, load/soak tests, dependency/security scanning and
   disaster recovery were not performed.
5. **Legacy IBAN migration is operational.** Deployments with existing rows must
   run `encrypt_ibans --dry-run` and then `encrypt_ibans`; this report cannot
   certify data that was not present in the local test database.
6. **Database append-only enforcement remains unverified.** Application guards
   are tested; the SQL control must be executed and verified with the runtime
   role before claiming PostgreSQL immutability.

## 7. Changed files

Code and configuration:

- `common/crypto.py` (new)
- `common/models.py`
- `config/settings/base.py`
- `config/settings/production.py`
- `requirements/base.txt`
- `.env.example`
- `apps/accounts/services.py`
- `apps/bank_accounts/models.py`
- `apps/bank_accounts/services.py`
- `apps/bank_accounts/providers.py`
- `apps/bank_accounts/admin.py`
- `apps/bank_accounts/management/__init__.py` (new)
- `apps/bank_accounts/management/commands/__init__.py` (new)
- `apps/bank_accounts/management/commands/encrypt_ibans.py` (new)
- `apps/bank_accounts/migrations/0002_remove_sellerpayoutaccount_uniq_user_iban_and_more.py` (new)
- `apps/deliveries/services.py`
- `apps/ledger/services.py`
- `apps/ledger/migrations/0003_seed_supplier_accounts.py` (new)
- `apps/orders/services.py`
- `apps/orders/serializers.py`
- `apps/payments/models.py`
- `apps/payments/services.py`
- `apps/payments/providers/sandbox.py`
- `apps/payments/migrations/0002_remove_payment_uniq_active_payment_per_order_and_more.py` (new)
- `apps/sourcing/models.py`
- `apps/sourcing/services.py`
- `apps/sourcing/serializers.py`
- `apps/sourcing/admin.py`
- `apps/sourcing/views.py`
- `apps/sourcing/migrations/0002_supplierpurchase_order_alter_supplierpurchase_offer_and_more.py` (new)
- `scripts/postgres_append_only.sql` (new)
- `scripts/postgres_append_only_verify.sql` (new)

Tests:

- `tests/test_accounts.py`
- `tests/test_bank_accounts.py`
- `tests/test_ledger.py`
- `tests/test_payments.py`
- `tests/test_sourcing.py`

Documentation:

- `README.md`
- `docs/accounting-ledger.md`
- `docs/api.md`
- `docs/architecture.md`
- `docs/bank-verification.md`
- `docs/business-rules.md`
- `docs/data-dictionary.md`
- `docs/deployment-runbook.md`
- `docs/erd.md`
- `docs/local-development.md`
- `docs/openapi.yaml` (regenerated)
- `docs/payment-provider-integration.md`
- `docs/security.md`
- `docs/testing.md`
- `docs/BACKEND_REMEDIATION_REPORT.md` (this report)

## 8. Readiness verdict

The requested backend remediation is **complete for review and staging
validation**. The code and tests are consistent, fail closed, and preserve the
existing business rules: 5% C2C commission on item price only, shipping excluded,
NULL minimum, 24-hour reservation, buyer-only delivery confirmation,
manager-reviewed refunds, daily settlement, zero-commission SUPPLIED orders, and
append-only integer-rial accounting.

The system is **not production-ready yet**. Production readiness requires the
blockers in section 6 to be closed, especially PostgreSQL migration/concurrency
execution, append-only trigger/privilege verification, real-provider
certification, secret-manager key provisioning and the legacy IBAN migration
rehearsal. None of those can be honestly claimed as PASS from this environment.

## 9. Delivery and safety confirmation

- No production system, production database or shared staging database was
  accessed.
- No migration was applied to a real database; only the SQLite test database was
  used.
- No real payment, bank-verification, payout or SMS provider was contacted; no
  real money was moved.
- No code was committed, staged or pushed by this work. The parent repository
  remains on branch `master` at `HEAD 3befa06`; the project files are untracked
  in that parent repository, aside from a pre-existing staged prompt file. No Git
  index change was made during the remediation.
- No frontend/UI was started.
- Historical documentation was retained; corrections were made by editing the
  affected active docs rather than deleting reports.
- Delivery archive: `CampusBook_Backend_Source.zip` (rebuilt from this source;
  size and SHA-256 are reported in the delivery message because this report is
  itself inside the archive).

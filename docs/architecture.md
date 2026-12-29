# CampusBook Backend Architecture

Status: **implemented backend, local/test sandbox only. Not production-ready and not deployed.**

CampusBook is a Django 5.2 modular monolith for a university second-hand book
marketplace. The backend exposes a versioned REST API under `/api/v1/`. There is
no frontend in this repository and none was started as part of this delivery.

## 1. Architectural goals

- Keep every domain boundary explicit inside one deployable Django project.
- Make money movement auditable and fail-closed.
- Separate marketplace behavior (C2C student-to-student) from CampusBook-supplied
  book sourcing (SUPPLIED).
- Keep production integrations unconfigured until a contractually approved
  payment, bank-verification and payout provider exists.
- Support fast local testing on SQLite while documenting and preferring PostgreSQL
  for concurrency-sensitive behavior.

## 2. Runtime shape

```
Client (future frontend)
        |
        | HTTPS + JSON + JWT (Bearer)
        v
Django WSGI/ASGI application
  - config.urls / config.api_urls
  - DRF authentication, permissions, throttles, exception envelope
  - domain apps (19)
        |
        +--> PostgreSQL (production target) / SQLite (local & test)
        |
        +--> Celery worker + Celery beat (Redis broker in the supplied compose file)
        |
        +--> Provider boundaries:
               payment (sandbox only / disabled)
               bank ownership verification (sandbox only / disabled)
               payout (sandbox only / disabled)
               SMS (console only / disabled)
```

The repository contains a `Dockerfile` and `docker-compose.yml` for local
evaluation only. Docker is not available in the build environment used to create
this delivery, and no container deployment was performed or verified.

## 3. Django project layout

| Path | Responsibility |
| --- | --- |
| `config/settings/base.py` | Shared settings, DRF, JWT, logging, file policy, Celery schedule |
| `config/settings/local.py` | Local SQLite + sandbox provider defaults, `.env` loader |
| `config/settings/test.py` | Deterministic SQLite test profile, in-memory cache, eager Celery |
| `config/settings/production.py` | HTTPS/security settings, PostgreSQL required, sandbox forbidden, providers fail closed |
| `config/api_urls.py` | Aggregates all versioned app routes |
| `common/` | Shared abstract models, validators, pagination, exceptions, permissions, storage, logging filters |
| `apps/` | Domain modules (see below) |
| `tests/` | Cross-app behavior tests (see `testing.md`) |
| `docs/` | Architecture, API, operations and financial documentation |

### Domain modules

| App | Core models | Responsibility |
| --- | --- | --- |
| `accounts` | `User`, `StudentProfile`, `StudentDocument`, `StudentVerificationRequest`, `OTPCode` | Phone-first identity, OTP, JWT subject, student verification, private documents |
| `universities` | `University` | University catalog and seed data |
| `catalog` | `Category`, `Book`, `BookEdition` | Bibliographic catalog |
| `listings` | `Listing`, `ListingImage`, `ListingReport` | C2C physical-copy listings, moderation reports |
| `reservations` | `ListingReservation` | 24-hour default reservation lifecycle |
| `orders` | `Order`, `OrderItem`, `OrderStatusEvent`, `CancellationRequest` | Order snapshot, allowed transitions, cancellation workflow |
| `commissions` | `CommissionSnapshot` | Immutable 5% C2C commission snapshot at order time |
| `sourcing` | `BookRequest`, `Supplier`, `SourcingOffer`, `SupplierPurchase`, `InventoryItem` | Demand requests and SUPPLIED fulfillment |
| `deliveries` | `DeliveryConfirmation` | In-person handover confirmation |
| `ledger` | `LedgerAccount`, `JournalEntry`, `LedgerLine` | Double-entry journal, reversal, trial balance |
| `payments` | `Payment`, `PaymentEvent` | Payment initiation, signed webhook, server verification, late-success quarantine |
| `refunds` | `Refund` | Admin-reviewed original-payment refunds and ledger reversal |
| `disputes` | `Dispute`, `DisputeAction` | Exceptional post-delivery disputes and audit trail |
| `bank_accounts` | `SellerPayoutAccount`, `BankVerificationAttempt`, `PayoutVerificationEvent` | IBAN registration, provider evidence, admin decision, default destination |
| `settlements` | `SettlementBatch`, `SellerPayout`, `SettlementHold`, `PayoutEvent` | Daily eligibility batches, holds, snapshots, confirmed payout |
| `reconciliation` | `ReconciliationBatch`, `ExternalTransaction`, `ReconciliationItem`, `FinancialDiscrepancy`, `DiscrepancyAction` | Statement import, exact matching, discrepancies, holds |
| `notifications` | `Notification` | In-app notifications |
| `audit` | `AuditLog` | Append-only audit trail |
| `administration` | `SystemSetting`, `SettingChangeLog` | Validated settings and change history |

## 4. Request and write flow

1. A request reaches Django through WSGI/ASGI.
2. DRF authenticates a SimpleJWT access token; admin endpoints require
   `is_staff=True`.
3. The view validates input with a serializer.
4. A service function performs the state change inside `transaction.atomic()`,
   taking row locks where required.
5. Payment initiation and OTP delivery are staged so their external calls run
   **after** the database transaction commits, without holding a connection or
   row lock. The committed intent/reference is the reconciliation anchor.
6. The service records domain events plus `AuditLog` where the action is
   sensitive.
7. The API returns a JSON representation. Domain errors use a consistent
   envelope: `{"error": {"code": "...", "message": "..."}}`.

Views intentionally do not contain lifecycle state changes. Services own order
transitions, payments, refunds, settlement, bank-account decisions and
reconciliation.

## 5. Key invariants

- All timestamps are UTC and timezone-aware (`USE_TZ=True`, `TIME_ZONE="UTC"`).
- Money is integer rial (`PositiveBigIntegerField` / `int`). No floats.
- Order totals satisfy `total = item_price + shipping_fee` (database check).
- A C2C commission is exactly 500 bps (5%) of item price at order time.
  Shipping is excluded. Minimum commission is `NULL` (no minimum).
- A payment success outside the live order/payment window becomes
  `LATE_SUCCESS`; it never revives an expired or cancelled order.
- A successful payment whose payer is not the order buyer is fail-closed before
  order/ledger side effects.
- Only the buyer confirms delivery; that confirmation sets `completed_at` and
  starts settlement eligibility.
- A SUPPLIED order is ready for handover only when the exact copy allocated to
  that order is `RESERVED`, matches the offer edition and (when purchase-linked)
  has a physically `RECEIVED` supplier purchase. Missing, unreceived, damaged,
  sold or another order's copies fail closed before delivery/completion/COGS.
- A refund is linked to one successful payment and cumulative refunds cannot
  exceed the captured amount.
- Each paid SUPPLIED order has one order-linked supplier purchase; supplier
  receipt postings are idempotent and failure reverses only that purchase.
- IBAN plaintext is encrypted at rest; API/admin output is masked.
- A payout is created once per order and becomes `PAID` only after provider
  confirmation and ledger posting.
- Only a `VERIFIED` default bank account can fund a payout.
- Matching in reconciliation uses exact provider references only.
- Imported external statement rows and all ledger entries are append-only at
  the application layer; PostgreSQL triggers/privileges are supplied but not
  executed in this delivery.
- Sandbox providers are rejected by production settings.

## 6. Asynchronous work

Celery tasks are defined but require a running broker/worker in environments
where `CELERY_TASK_ALWAYS_EAGER=False`:

| Task | Default cadence | Purpose |
| --- | --- | --- |
| `expire_reservations` | 5 min | Release expired reservations that have no successful payment |
| `expire_supplied_quotes` | 5 min | Expire unpaid SUPPLIED orders past quote expiry |
| `expire_sourcing_offers` | 10 min | Mark lapsed sourcing offers expired |
| `create_daily_batch` | 2 h | Build/update daily settlement eligibility batch |
| `create_reconciliation_batch` | 3 h | Create daily reconciliation batch (provider `sandbox` by default) |

Tasks are idempotent at the service level: repeated execution re-checks state
under lock and does not duplicate financial records.

## 7. Provider boundary architecture

Provider adapters are isolated behind factories:

- `apps.payments.providers.get_payment_provider()`
- `apps.bank_accounts.providers.get_bank_verification_provider()`
- `apps.settlements.providers.get_payout_provider()`
- `apps.accounts.sms.get_sms_provider()`

Each factory returns a disabled implementation unless an explicitly allowed
sandbox mode is active or a real adapter has been implemented and configured.
Production settings refuse `sandbox`. There is no real payment, wallet, escrow,
SMS, bank or payout connection in this repository.

## 8. Data and storage

- PostgreSQL is the intended production database (partial unique constraints,
  `select_for_update`, concurrency tests).
- SQLite is used by the test profile for speed; PostgreSQL-specific concurrency
  behavior is not claimed as verified.
- Listing images use the default media storage.
- Student verification documents use `common.storage.private_storage`
  (`PRIVATE_MEDIA_ROOT`), outside the public media URL.
- Upload size, extension and content checks are enforced in services and
  serializers.

## 9. Explicit non-goals of this delivery

- No frontend, UI or UX work.
- No real payment gateway, wallet, escrow, bank connection, SMS or payout.
- No deployment, production infrastructure, domain, TLS certificate or CI/CD.
- No claim of production readiness, regulatory approval, PCI scope or provider
  certification.

See `deployment-runbook.md` for the gap list that must be closed before any real
deployment.

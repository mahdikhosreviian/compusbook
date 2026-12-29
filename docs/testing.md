# Testing

Status: **243 tests passed, 2 skipped** on the default SQLite test profile. Both
skips are real row-lock concurrency tests that require PostgreSQL: the same-copy
double-allocation race and the CB-11 cancellation-vs-late-receipt race. The
PostgreSQL and concurrency suite was **not executed** because no PostgreSQL
server or Docker runtime is available in the delivery environment. This is a
SKIP, not a PASS.

## 1. How to run

From the project root (`C:\path\to\project\Compusbook` on the delivery machine):

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe manage.py check --settings=config.settings.test
.\.venv\Scripts\python.exe manage.py makemigrations --check --dry-run --settings=config.settings.test
.\.venv\Scripts\python.exe manage.py spectacular --file docs/openapi.yaml --settings=config.settings.test
```

Default test settings: `config.settings.test` (declared in `pyproject.toml`).
The database is SQLite at `test-db.sqlite3`; media goes to `test-media/` and
`test-private-media/`. These artifacts are excluded from the delivery ZIP.

## 2. Test profile

- SQLite file database (`test-db.sqlite3`) for speed and zero external services.
- MD5 password hasher (test only).
- LocMem cache and email backend.
- Celery eager mode.
- Sandbox payment/bank/payout providers, console SMS, OTP debug code enabled
  (test only).
- Throttle rates set very high so functional tests are not rate-limited.
- `TEST_DB=postgres` switches to PostgreSQL using `DB_*` variables and
  `DB_TEST_NAME`.

## 3. Last recorded run

```
243 passed, 2 skipped in 16.91s
```

The skips are `test_two_concurrent_orders_cannot_allocate_same_copy` and
`test_concurrent_cancellation_and_late_receipt_never_allocate_to_inactive_order`,
both guarded by `connection.vendor == "postgresql"`.

Also recorded:

- `ruff check .` → All checks passed.
- `manage.py check` → 0 issues.
- `makemigrations --check --dry-run` → No changes detected (includes the new
  `sourcing.0004` field migration).
- `spectacular` → exit 0, 0 errors, 0 warnings after enum/operation-id naming
  cleanup. The schema was not regenerated for CB-10/CB-11 because no API surface
  changed. The schema generation log is not part of the delivery.
- `compileall apps common config tests` → OK.

## 4. Coverage by test module

| Module | Tests | Focus |
| --- | ---: | --- |
| `tests/test_accounts.py` | 23 | Registration, OTP hashing/attempts/expiry, SMS-outside-transaction, verification, permissions |
| `tests/test_listings_orders.py` | 15 | Listing lifecycle, order creation, reservation, commission snapshot |
| `tests/test_payments.py` | 25 | Staged initiation, idempotency, timeouts/unknown, early callback, payer mismatch, webhook signature, late success, ledger capture |
| `tests/test_refunds_disputes.py` | 22 | Refund caps/approval, split-refund commission rounding, late-payment terminal-order refunds, provider-disabled behavior, disputes, holds |
| `tests/test_bank_accounts.py` | 28 | IBAN encryption/fingerprint/masking, legacy migration, holder match, provider evidence, admin decision, defaults |
| `tests/test_settlements.py` | 16 | Eligibility, daily batch, payout/ledger, hold rollback, batch finalize |
| `tests/test_ledger.py` | 20 | Balanced entries, append-only guards, strict idempotency, supplier postings, linked multi-copy split, inactive-order inventory posting, reversal, trial balance |
| `tests/test_reconciliation.py` | 24 | Import, exact matching, discrepancies, holds, dry run, status transitions |
| `tests/test_sourcing.py` | 52 | Requests, offer/cancellation races, per-order purchases, CB-08 manual/linked failure isolation, CB-09 per-copy inventory, CB-10 physical receipt/delivery fail-closed rules, CB-11 late receipt/inactive-order stock and reserved-copy failure guards, stock allocation/release, COGS, migration logic |
| `tests/test_api_surface.py` | 20 | Health, OpenAPI, auth requirements, pagination, settings, permissions |

Total collected: 245 (243 pass, 2 PostgreSQL-only concurrency skips).

## 5. What is verified

- OTP failure attempts persist and cannot be bypassed; expired/consumed codes are
  rejected. The SMS provider call runs after the OTP transaction commits, and a
  delivery failure consumes the newly issued code and is audited.
- A payment cannot be initiated when the provider is disabled; no payment row is
  created.
- Payment initiation commits the intent first and calls the provider with no
  open transaction. Timeout/unknown outcomes become `INITIATION_UNKNOWN`; an
  idempotent retry does not call the provider again; an early callback wins; a
  finalization failure leaves a reconcilable intent; a payer mismatch is
  fail-closed with no order/ledger side effect.
- Webhook HMAC and timestamp checks are enforced; duplicate events are
  idempotent.
- A successful payment after expiry/cancellation becomes `LATE_SUCCESS` and does
  not revive the order.
- Commission is 5%, shipping-excluded, minimum `NULL`, and immutable per order.
- Refund cumulative cap, admin approval, provider-disabled fail-closed path,
  payout-paid block and ledger reversal.
- Bank provider success does not verify an account; admin decision is required;
  holder mismatch, default rules, suspension and replacement behavior.
- IBAN ciphertext/fingerprint at rest, masked API output, legacy plaintext
  encryption (including partial `save(update_fields=...)`) and the one-time
  `encrypt_ibans` command.
- Settlement eligibility excludes open disputes, active holds, missing verified
  default accounts; payout failure/hold paths preserve honest state.
- One payout per order and provider confirmation before `PAID`.
- Ledger balance, append-only instance/queryset guards, identical-payload
  idempotency, same-reference/different-payload rejection, reversal and supplier
  purchase postings/reversals.
- Reconciliation exact-reference matching, unknown-transaction quarantine,
  duplicate handling, holds and status transitions.
- Sourcing offer expiry commits before raising; expired offers cannot be
  accepted; a cancelled request rejects new offers and acceptance; a
  multi-quantity offer produces one purchase per paid order when stock is not
  available.
- CB-08: failing a manual purchase with `order_id=NULL` never refunds an order,
  even when a paid order shares its offer; only an explicit purchase-order link
  can refund; repeated failure creates no second refund/reversal; manual and
  linked purchases remain independent.
- CB-09: a three-copy purchase creates three traceable items; stock is reserved
  at offer acceptance, sold copies become `SOLD`, cancellation/full refund
  releases only `RESERVED` copies, damaged/sold copies cannot be reused, a
  second order cannot reserve the same copy, and selling stock posts COGS once.
  Migration logic is exercised directly for legacy multi-copy and allocation
  backfill, but not against a real PostgreSQL database.
- CB-10: a SUPPLIED order is ready only when a physically received copy is
  explicitly allocated to it. Payment alone leaves it `PAID`; an `ORDERED`
  purchase, missing copy, damaged/sold copy or another order's copy cannot be
  delivered. Receipt without a linked edition fails without changing state or
  posting cost. Failed confirmations create no delivery record, completion
  event, settlement eligibility or duplicate ledger/COGS entry. Repeated
  confirmation is idempotent, cancellation after receipt releases the allocated
  copy, and C2C delivery still requires no inventory row.
- CB-11: a late receipt for a `CANCELLED`/`REFUNDED`/`EXPIRED`/`COMPLETED`/unpaid
  order creates `AVAILABLE` stock with `allocated_order = NULL`; it is never
  assigned back to that order or silently handed to another. The copy debits
  `INVENTORY` (not `SUPPLIED_COGS`) and the supplier payable still posts. Receipt
  during `REFUND_PENDING` keeps the copy reserved and posts COGS; completing the
  refund releases it. Receipt during `CANCELLATION_REVIEW` reserves the copy, and
  rejecting the cancellation moves the order to `READY_FOR_HANDOVER` only when
  the copy is deliverable. Repeated receipt is rejected without duplicate stock
  or ledger lines. A free late-receipt copy can later be reserved by a normal
  order and then posts sale COGS exactly once. Failing a purchase cannot damage a
  copy reserved for another order.
- API health, schema generation and authentication requirements.

## 6. What is not verified

### PostgreSQL and concurrency — SKIPPED

The delivery environment has no `postgres.exe`/`initdb.exe`, no Docker and no
available embedded PostgreSQL package. Therefore these were not run:

- real PostgreSQL migrations,
- `select_for_update` behavior under concurrent requests,
- partial unique constraints on PostgreSQL,
- race tests for double payment, double refund, double payout,
- simultaneous settlement/reconciliation runs,
- database-level append-only triggers/grants
  (`scripts/postgres_append_only.sql`).

The code uses PostgreSQL-compatible locks and constraints, but this is a design
claim, not an executed verification. See `local-development.md` for how to run
the PostgreSQL suite once a server exists.

### Not covered by automated tests

- Real provider certification or sandbox of a specific vendor.
- Browser/frontend integration (no frontend).
- Load/performance/soak testing.
- Security scanning, dependency CVE audit, penetration testing.
- Backup/restore, failover, disaster recovery.
- Email/SMS delivery.
- File malware scanning.
- Production deployment, TLS, proxy, Celery worker/beat in a real cluster.
- Data retention/privacy workflows.

## 7. Test design notes

- Tests call services directly for lifecycle/financial rules and use the API
  client for surface/permission checks.
- `tests/conftest.py` provides users, verified students, admin, listings,
  payments, bank accounts, paid/payout fixtures.
- Financial tests assert ledger balance and immutable state, not just HTTP
  status.
- Provider-disabled paths are tested explicitly; they assert no false success.
- Time-sensitive tests use explicit timestamps and timezone-aware datetimes.
- The suite uses Django's test database lifecycle; it does not touch a real
  database.

## 8. PostgreSQL run procedure

When a PostgreSQL server is available:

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

Then add/execute the concurrency-marked tests (`@pytest.mark.postgresql`,
`@pytest.mark.concurrency`) against real PostgreSQL. Until that run exists, the
final report must keep this item as SKIP.

## 9. Quality gates used

| Gate | Result |
| --- | --- |
| `pytest` (SQLite) | PASS — 243 passed, 2 skipped |
| `ruff check .` | PASS |
| `manage.py check` (test settings) | PASS — 0 issues |
| `makemigrations --check` | PASS — no changes |
| OpenAPI generation | PASS — exit 0, 0 errors, 0 warnings |
| `compileall` | PASS — 0 errors |
| PostgreSQL/concurrency | SKIP — no server/Docker |
| Production deployment smoke | NOT RUN — out of scope |

## 10. Recommended next tests

1. PostgreSQL concurrency: two simultaneous payment initiations, webhook
   captures, refund approvals and payout processing.
2. Property-based tests for commission integer math and refund allocation.
3. API contract tests generated from `openapi.yaml`.
4. Permission matrix tests for every object endpoint (IDOR).
5. File-upload fuzzing and malware scanning integration.
6. Reconciliation large-file and malformed-input tests.
7. Failure injection for provider timeout/partial response.
8. End-to-end sandbox flow through a future frontend.
9. Load tests for listing search and order creation.
10. Backup/restore and financial reconciliation drills.

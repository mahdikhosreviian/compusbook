# CampusBook — بازارچه آنلاین کتاب دست‌دوم دانشگاهی

**CampusBook** یک بازارچه آنلاین کتاب دست‌دوم برای دانشگاه بوعلی سیناست که خرید و فروش کتاب بین دانشجویان را به‌صورت امن و ساختارمند ممکن می‌کند.

## معرفی کلی

این مخزن شامل بک‌اند و فرانت‌اندهای پروژه است:

| بخش | توضیح |
|---|---|
| `apps/`، `common/`، `config/` | بک‌اند Django به‌صورت مونولیت ماژولار با REST API نسخه‌دار (`/api/v1/`) |
| `fronted/` | فرانت‌اند نسخه اول با Vite + React + TypeScript |
| `frontend-v2/` | فرانت‌اند نسخه بازنگری‌شده (Vite + React + TypeScript) |
| `tests/` | تست‌های رفتاری و یکپارچه |
| `docs/` | مستندات معماری، داده، API، مالی، امنیت و استقرار |

### امکانات اصلی

- **حساب کاربری:** ثبت‌نام و ورود با شماره موبایل، JWT، کد یک‌بارمصرف (OTP) و تأیید دانشجویی با مدارک خصوصی
- **کاتالوگ:** دانشگاه‌ها و کتاب‌ها (مدیریت توسط کارکنان)
- **آگهی‌ها:** ثبت آگهی فروش کتاب به‌صورت C2C با تصویر و امکان گزارش تخلف
- **سفارش‌ها:** رزرو پیش‌فرض ۲۴ ساعته، قرنطینه پرداخت دیرهنگام و مدیریت لغو
- **مالی:** کمیسیون ۵٪ از قیمت کالا (بدون هزینه ارسال)، پرداخت با درگاه آزمایشی، وب‌هوک امضاشده، تأیید سمت سرور و دفتر کل دوطرفه (Double-Entry Ledger) با مبالغ ریالی
- **بازپرداخت و تسویه:** بازپرداخت به حساب اصلی با تأیید مدیر، حساب بانکی فروشنده با اعتبارسنجی شبا، تسویه روزانه و پرداخت با تأیید ارائه‌دهنده
- **تحویل و اختلافات:** تأیید تحویل حضوری، مدیریت اختلافات و مغایرت‌گیری
- **زیرساخت:** اعلان‌های درون‌برنامه‌ای، لاگ حسابرسی، تنظیمات معتبرسنجی‌شده، health check و مستندات OpenAPI

> توجه: پروژه در مرحله پیاده‌سازی و ارزیابی محلی/تستی است و برای تولید آماده نیست. درگاه پرداخت، احراز حساب بانکی، تسویه و پیامک واقعی متصل نشده‌اند و ارائه‌دهنده‌های sandbox فقط برای محیط محلی/تست هستند.

---

## English — Backend details

Backend for **CampusBook**, a university second-hand book marketplace for
Bu-Ali Sina University. This repository contains a Django modular monolith and a
versioned REST API, together with the two React frontends under `fronted/` and
`frontend-v2/`.

> **Status: implemented backend for local/test evaluation. Not deployed and not
> production-ready.** Real payment, bank-verification, payout and SMS providers
> are not connected. Sandbox adapters are local/test only, and production
> settings fail closed.

## 1. What is implemented

- Phone-first accounts, JWT authentication, OTP login/verification, student
  verification with private documents.
- University and book catalog (staff-managed), C2C listings with images and
  reports.
- C2C orders with a **24-hour default reservation**, late-payment quarantine and
  no order revival.
- Immutable commission snapshot: **5% (500 bps) of item price only**; shipping is
  excluded and minimum commission is `NULL` (not decided/applied).
- Payment initiation, HMAC-signed sandbox webhook, server-side verification,
  idempotency and ledger capture.
- Admin-reviewed refunds to the original payment only, cumulative caps, ledger
  reversal, payout-paid block.
- In-person delivery confirmation and disputes.
- Seller bank accounts: IBAN validation, holder-name match, provider evidence,
  admin decision, default-account rules and replacement/suspension flow.
- Daily settlement batches, holds, one payout per order, destination snapshots,
  provider-confirmed payout and ledger posting.
- Double-entry ledger (integer rial) with immutable entries, reversal and trial
  balance.
- Reconciliation import (JSON/CSV), exact-reference matching, discrepancies,
  settlement holds, dry-run and audited resolution.
- In-app notifications, append-only audit log, validated settings, health check
  and OpenAPI documentation.

## 2. Architecture

```
config/            Django project, settings (base/local/test/production), URLs
apps/              19 domain modules (accounts … administration)
common/            shared models, validators, permissions, pagination, errors,
                   private storage, log redaction
tests/             cross-app behavior tests
docs/              architecture, data dictionary, ERD, API, financial and ops docs
requirements/      pinned base and dev dependencies
```

Within each app, views handle HTTP, serializers validate input, and services own
state changes and invariants. Financial writes use database transactions and row
locks. PostgreSQL is the intended production database; SQLite is the local/test
default.

See [`docs/architecture.md`](docs/architecture.md) and
[`docs/erd.md`](docs/erd.md).

## 3. Requirements

- Python 3.12–3.13 (tested with 3.13.9)
- pip and a virtual environment
- Optional: PostgreSQL 16+, Redis 7+
- Optional: Docker/Docker Compose (the compose file was **not** built or tested
  here)

## 4. Quick start (local, SQLite, sandbox)

```powershell
cd C:\path\to\project\Compusbook

py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements\dev.txt

Copy-Item .env.example .env
# Set a local-only DJANGO_SECRET_KEY in .env; never commit .env.

.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py createsuperuser
.\.venv\Scripts\python.exe manage.py runserver
```

- API base path: `/api/v1/`
- Health: <http://127.0.0.1:8000/api/v1/health/>
- Swagger UI: <http://127.0.0.1:8000/api/docs/>
- OpenAPI schema: <http://127.0.0.1:8000/api/schema/>
- Django admin: <http://127.0.0.1:8000/admin/>

`manage.py` uses `config.settings.local` by default. Local defaults are SQLite,
sandbox providers, console SMS (no-op) and eager Celery. The OTP `debug_code` is
returned locally so no SMS is required. See
[`docs/local-development.md`](docs/local-development.md).

## 5. Environment variables

[`.env.example`](.env.example) lists every supported variable with placeholders.
The most important groups:

- Django: `DJANGO_SETTINGS_MODULE`, `DJANGO_SECRET_KEY`, `DJANGO_DEBUG`,
  `DJANGO_ALLOWED_HOSTS`
- Database: `DB_ENGINE`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`,
  `DB_PORT`, or `SQLITE_PATH`
- Providers: `PAYMENT_PROVIDER_MODE`, `BANK_VERIFICATION_PROVIDER_MODE`,
  `PAYOUT_PROVIDER_MODE`, `ALLOW_SANDBOX_PROVIDERS`,
  `PAYMENT_PROVIDER_APPROVED`, `PAYOUT_PROVIDER_APPROVED`
- OTP/SMS: `SMS_PROVIDER`, `SMS_PROVIDER_ENABLED`, `OTP_*`
- Celery: `CELERY_BROKER_URL`, `CELERY_RESULT_BACKEND`,
  `CELERY_TASK_ALWAYS_EAGER`
- CORS/CSRF: `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`

No real secret or credential belongs in this repository. `.env` is ignored by
Git. Production requires PostgreSQL, a real `SECRET_KEY`, `ALLOWED_HOSTS`,
`CSRF_TRUSTED_ORIGINS`, `IBAN_ENCRYPTION_KEY` and rejects sandbox providers.

## 6. Migrations and seed data

```powershell
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py showmigrations
.\.venv\Scripts\python.exe manage.py makemigrations --check --dry-run
```

Migrations seed the university, default system settings and the chart of
accounts. Catalog data is created through `/admin/` or the staff-only catalog
API. Do not edit applied migrations; create a new migration instead.

## 7. Running tests and checks

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe manage.py check --settings=config.settings.test
.\.venv\Scripts\python.exe manage.py makemigrations --check --dry-run --settings=config.settings.test
.\.venv\Scripts\python.exe manage.py spectacular --file docs/openapi.yaml --settings=config.settings.test
```

Recorded baseline on SQLite:

```
243 passed, 2 skipped
ruff: All checks passed
Django check: 0 issues
makemigrations: No changes detected
OpenAPI: 0 errors, 0 warnings
```

The two skips are PostgreSQL-only row-lock concurrency tests: same-copy double
allocation and the CB-11 cancellation-vs-late-receipt race. See the CB-08/CB-09
remediation report for the inventory model, migration and financial controls,
the CB-10 report for the physical-receipt/delivery fail-closed rules, and the
CB-11 report for inactive-order late receipt and stock-release correctness.

**PostgreSQL and concurrency tests were not run** (no PostgreSQL server or
Docker in the delivery environment). They are reported as SKIP, not PASS. See
[`docs/testing.md`](docs/testing.md) for the exact procedure and gaps.

## 8. API documentation

- Interactive docs: `/api/docs/`
- Schema: `/api/schema/`
- Generated contract: [`docs/openapi.yaml`](docs/openapi.yaml)
- Endpoint guide: [`docs/api.md`](docs/api.md)

Errors use a consistent envelope:

```json
{"error": {"code": "machine_code", "message": "Human-readable message."}}
```

Money-moving endpoints require an `Idempotency-Key` header. All amounts are
integer rial. Timestamps are UTC ISO-8601.

## 9. Provider status

| Boundary | Current implementation | Production |
| --- | --- | --- |
| Payment | Sandbox HMAC webhook + server verification | Disabled/fail-closed until an approved adapter exists |
| Bank ownership | Sandbox (even last IBAN digit) + admin decision | Disabled/fail-closed |
| Payout | Sandbox fake confirmation + ledger posting | Disabled/fail-closed |
| SMS | Console no-op stub; OTP debug locally | Disabled/fail-closed |

There is **no** wallet, escrow, real bank connection, real payout or real SMS in
this repository. `PAYMENT_PROVIDER_MODE`, `BANK_VERIFICATION_PROVIDER_MODE` and
`PAYOUT_PROVIDER_MODE` default to `disabled`; production refuses `sandbox`.

## 10. Financial rules (summary)

- C2C commission: 500 bps = 5%, base = item price, shipping excluded.
- Minimum commission: not decided, stored as `NULL`, never applied.
- Reservation: 24 hours by default, configurable 1–168 hours; expiry never
  revives an order.
- Late payment: `LATE_SUCCESS`, admin alert, no capture ledger entry.
- Refund: original payment only, admin approval, cumulative cap, ledger reversal.
- Settlement: daily eligibility batch, verified default bank account, one payout
  per order, `PAID` only after provider confirmation and ledger posting.
- Ledger: double-entry, integer rial, append-only, balanced and idempotent by
  reference.
- SUPPLIED delivery: payment creates the demand/purchase; handover requires a
  physically received copy explicitly allocated to that order. An `ORDERED`
  purchase or missing/damaged/sold/other-order copy cannot be delivered.

Details: [`docs/business-rules.md`](docs/business-rules.md) and
[`docs/accounting-ledger.md`](docs/accounting-ledger.md).

## 11. Documentation index

| Document | Content |
| --- | --- |
| [`docs/architecture.md`](docs/architecture.md) | Runtime shape, modules, request flow, invariants |
| [`docs/data-dictionary.md`](docs/data-dictionary.md) | Generated model/field reference |
| [`docs/erd.md`](docs/erd.md) | Relationship diagrams |
| [`docs/business-rules.md`](docs/business-rules.md) | Enforced rules by domain |
| [`docs/api.md`](docs/api.md) | Endpoint catalog and conventions |
| [`docs/openapi.yaml`](docs/openapi.yaml) | Generated OpenAPI 3 contract |
| [`docs/accounting-ledger.md`](docs/accounting-ledger.md) | Journal postings, reversal, payout |
| [`docs/payment-provider-integration.md`](docs/payment-provider-integration.md) | Provider contract, webhook, production gaps |
| [`docs/bank-verification.md`](docs/bank-verification.md) | IBAN workflow and admin decision |
| [`docs/reconciliation.md`](docs/reconciliation.md) | Import, exact matching, discrepancies, holds |
| [`docs/security.md`](docs/security.md) | Controls and known gaps |
| [`docs/testing.md`](docs/testing.md) | What is and is not verified |
| [`docs/CB_10_REMEDIATION_REPORT.md`](docs/CB_10_REMEDIATION_REPORT.md) | CB-10 physical-receipt/delivery remediation report |
| [`docs/CB_11_REMEDIATION_REPORT.md`](docs/CB_11_REMEDIATION_REPORT.md) | CB-11 late-receipt/inactive-order remediation report |
| [`docs/local-development.md`](docs/local-development.md) | Setup, PostgreSQL, Celery, troubleshooting |
| [`docs/deployment-runbook.md`](docs/deployment-runbook.md) | Draft deployment gates and procedures |

## 12. Docker Compose (untested)

`docker-compose.yml` describes a local evaluation stack (PostgreSQL, Redis, web,
worker, beat). It was **not** built or run because Docker is unavailable in the
delivery environment. It is not a production deployment. See
[`docs/deployment-runbook.md`](docs/deployment-runbook.md).

## 13. Non-goals and known limitations

- No frontend, UI or UX.
- No real payment, wallet, escrow, bank, SMS or payout integration.
- No production deployment, TLS, DNS, WAF, CI/CD or infrastructure-as-code.
- No PostgreSQL/concurrency test execution in this environment.
- No security certification, penetration test or PCI/regulatory assessment.
- No tax/statutory accounting, period close or financial statements beyond the
  trial balance.
- No antivirus/CDR for uploads; no metadata stripping.
- No automated backup/restore or monitoring.
- No claim of production readiness.

The full gap list is in [`docs/deployment-runbook.md`](docs/deployment-runbook.md)
and [`docs/security.md`](docs/security.md).

## 14. License / ownership

Internal project. No open-source license is granted by this repository.

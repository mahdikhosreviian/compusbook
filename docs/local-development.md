# Local Development

Status: this guide describes a **local/test** setup only. It does not deploy
anything, does not connect a real payment/bank/payout/SMS provider and must not
be used with production data or credentials.

## 1. Prerequisites

| Requirement | Notes |
| --- | --- |
| Python 3.12–3.13 | The delivered environment used Python 3.13.9 |
| Git | Repository checkout |
| PowerShell | Commands below are PowerShell; adapt for another shell |
| PostgreSQL 16+ | Optional for local use; required for the PostgreSQL test run and production |
| Redis 7+ | Optional; only needed for a real Celery worker/beat |
| Docker | Optional; the compose file is provided but was not built or tested here |

The project was developed and tested on Windows with SQLite. PostgreSQL server
binaries and Docker were not available in the delivery environment, which is why
the PostgreSQL/concurrency tests are reported as SKIP in `testing.md`.

## 2. First-time setup

```powershell
cd C:\path\to\project\Compusbook

py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements\dev.txt

Copy-Item .env.example .env
```

Edit `.env` and set at least a local-only `DJANGO_SECRET_KEY`. Generate one with:

```powershell
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(60))"
```

Then:

```powershell
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py createsuperuser
.\.venv\Scripts\python.exe manage.py runserver
```

- `manage.py` defaults to `config.settings.local`.
- `createsuperuser` asks for `phone` (the login identifier) and a password.
- The server listens on <http://127.0.0.1:8000/>.
- Django admin: <http://127.0.0.1:8000/admin/>.
- Swagger UI: <http://127.0.0.1:8000/api/docs/>.
- Health: <http://127.0.0.1:8000/api/v1/health/>.

If `.env` is absent, local settings generate an ephemeral `SECRET_KEY` and
sandbox secret. That works for a quick look, but JWTs and OTP hashes become
invalid after a restart. Use a local `.env` for normal development. Never commit
it.

## 3. Local defaults

`config/settings/local.py` sets:

| Setting | Local default | Meaning |
| --- | --- | --- |
| `DEBUG` | `True` | Debug pages enabled locally only |
| `DB_ENGINE` | `sqlite` | No PostgreSQL required |
| `PAYMENT_PROVIDER_MODE` | `sandbox` | Fake checkout; no real money |
| `BANK_VERIFICATION_PROVIDER_MODE` | `sandbox` | Deterministic fake ownership check |
| `PAYOUT_PROVIDER_MODE` | `sandbox` | Fake payout confirmation |
| `ALLOW_SANDBOX_PROVIDERS` | `true` | Allows the local stubs |
| `SMS_PROVIDER` | `console` | No-op stub; never sends or logs the OTP |
| `OTP_DEBUG_RETURN_CODE` | `true` | OTP code is returned by the local API |
| `CELERY_TASK_ALWAYS_EAGER` | `true` | Tasks run inline without a broker |

**These defaults are not a production configuration.** Production settings
reject SQLite and sandbox modes, and OTP debug is hard-disabled.

### Local OTP flow

1. Register with `POST /api/v1/auth/register/`.
2. Request a code with `POST /api/v1/auth/request-otp/`.
3. In local mode the response contains a `debug_code` field (and the OTP is
   stored hashed). No SMS is sent. Do not copy this behavior into production.
4. Verify with `POST /api/v1/auth/verify-otp/` and use the returned JWT.

The console SMS provider is an intentional stub. It discards the code and never
prints it. In the test profile the provider is enabled with a high throttle so
automated tests can exercise the flow.

## 4. Seed data

Migrations seed:

- `Bu-Ali Sina University` (`universities.0002_seed_bu_ali_sina`);
- default system settings, including the 24-hour reservation and 500 bps
  commission (`administration.0002_seed_settings`);
- the chart of accounts (`ledger.0002_seed_chart_of_accounts`).

Catalog data is **not** seeded. Create categories, books and editions through
`/admin/` or the staff-only catalog API. Listings and orders must be created
through the API/service flow so all invariants are enforced.

## 5. Environment variables

`.env.example` is the complete template with placeholders. Important groups:

| Group | Variables |
| --- | --- |
| Django | `DJANGO_SETTINGS_MODULE`, `DJANGO_SECRET_KEY`, `DJANGO_DEBUG`, `DJANGO_ALLOWED_HOSTS` |
| Database | `DB_ENGINE`, `SQLITE_PATH`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`, `DB_CONN_MAX_AGE` |
| Uploads | `MEDIA_ROOT`, `PRIVATE_MEDIA_ROOT`, `MAX_LISTING_IMAGE_BYTES`, `MAX_VERIFICATION_DOC_BYTES`, `MAX_RECONCILIATION_FILE_BYTES`, `MAX_LISTING_IMAGES` |
| JWT | `JWT_ACCESS_MINUTES`, `JWT_REFRESH_DAYS` |
| Throttles | `THROTTLE_ANON`, `THROTTLE_USER`, `THROTTLE_OTP`, `THROTTLE_AUTH`, `THROTTLE_PAYMENT`, `THROTTLE_SENSITIVE` |
| OTP/SMS | `SMS_PROVIDER`, `SMS_PROVIDER_ENABLED`, `OTP_TTL_SECONDS`, `OTP_MAX_ATTEMPTS`, `OTP_RESEND_COOLDOWN_SECONDS`, `OTP_MAX_PER_HOUR`, `OTP_DEBUG_RETURN_CODE` |
| Providers | `PAYMENT_PROVIDER_MODE`, `PAYMENT_SANDBOX_SECRET`, `PAYMENT_SANDBOX_WEBHOOK_TOLERANCE_SECONDS`, `BANK_VERIFICATION_PROVIDER_MODE`, `PAYOUT_PROVIDER_MODE`, `ALLOW_SANDBOX_PROVIDERS`, `PAYMENT_PROVIDER_APPROVED`, `PAYOUT_PROVIDER_APPROVED` |
| CORS/CSRF | `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS` |
| Celery | `CELERY_BROKER_URL`, `CELERY_RESULT_BACKEND`, `CELERY_TASK_ALWAYS_EAGER` |
| Logging/email | `LOG_LEVEL`, `APP_LOG_LEVEL`, `DEFAULT_FROM_EMAIL`, `EMAIL_*` |
| Test only | `TEST_DB`, `DB_TEST_NAME` |

There is no real provider credential in this repository. `PAYMENT_SANDBOX_SECRET`
is a local HMAC secret; use a random value, never a real provider key.

## 6. Running against PostgreSQL locally

PostgreSQL is the intended production database and the only backend that can
verify row-lock/concurrency behavior. To use it locally:

```dotenv
DB_ENGINE=postgresql
DB_NAME=campusbook
DB_USER=campusbook
DB_PASSWORD=<local-password>
DB_HOST=127.0.0.1
DB_PORT=5432
```

Create the database/user with your PostgreSQL installation, then:

```powershell
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py runserver
```

To run the test suite against PostgreSQL:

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

This was **not executed** in the delivery environment (no server/Docker). Until
it is executed, do not claim PostgreSQL concurrency is verified.

## 7. Celery locally

Local settings run tasks eagerly, so no broker is needed. To exercise a real
worker/beat:

```dotenv
CELERY_TASK_ALWAYS_EAGER=false
CELERY_BROKER_URL=redis://127.0.0.1:6379/0
CELERY_RESULT_BACKEND=redis://127.0.0.1:6379/1
```

```powershell
.\.venv\Scripts\celery.exe -A config.celery.app worker -l info
.\.venv\Scripts\celery.exe -A config.celery.app beat -l info
```

Tasks are idempotent at the service layer, but do not run multiple beat
schedulers against the same database without a leader-election plan.

## 8. Tests and checks

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe manage.py check --settings=config.settings.test
.\.venv\Scripts\python.exe manage.py makemigrations --check --dry-run --settings=config.settings.test
.\.venv\Scripts\python.exe manage.py spectacular --file docs/openapi.yaml --settings=config.settings.test
```

Expected baseline: 233 tests pass and 1 PostgreSQL-only concurrency test is
skipped on SQLite, ruff passes, Django check reports
0 issues and migrations are up to date. See `testing.md` for what is and is not
covered.

Test artifacts (`test-db.sqlite3`, `test-media/`, `test-private-media/`,
`test-static/`), caches and `.venv` are ignored by `.gitignore` and excluded from
the delivery ZIP.

## 9. Useful commands

```powershell
# Django shell
.\.venv\Scripts\python.exe manage.py shell

# Show migrations
.\.venv\Scripts\python.exe manage.py showmigrations

# Create migrations after a model change (review before committing)
.\.venv\Scripts\python.exe manage.py makemigrations

# Collect static files (local check; production uses its own pipeline)
.\.venv\Scripts\python.exe manage.py collectstatic --noinput

# Reset the local SQLite database (destroys local data only)
Remove-Item db.sqlite3
.\.venv\Scripts\python.exe manage.py migrate
```

Media uploads go to `media/`; student verification documents go to
`private-media/` through private storage. Both are local directories and must
not be committed.

## 10. Sandbox provider behavior

| Provider | Sandbox behavior |
| --- | --- |
| Payment | Creates a `sandbox.invalid` checkout reference; requires HMAC-signed webhook; server verification marks success |
| Bank verification | Even last IBAN digit succeeds; provider success still requires an admin decision |
| Payout | Returns a fake confirmation reference; no bank transfer occurs |
| SMS | No-op console stub; never sends or logs the code |

The payment webhook signing recipe is in `payment-provider-integration.md`.
Sandbox data is synthetic. Do not use real personal data, real IBANs or real
phone numbers in local testing.

## 11. Troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| `SECRET_KEY is not set` | Set `DJANGO_SECRET_KEY` in `.env` or use local settings |
| `DB_PASSWORD is not set` | `DB_ENGINE=postgresql` without a password; use SQLite locally or set `DB_PASSWORD` |
| `provider_disabled` | Provider mode is `disabled`; enable sandbox locally or configure an approved provider |
| `sms_provider_disabled` | `SMS_PROVIDER_ENABLED` is off in a non-local profile |
| OTP cooldown | Wait `OTP_RESEND_COOLDOWN_SECONDS` or use the test profile where it is 0 |
| `401` after restart | Ephemeral local `SECRET_KEY` changed; set a stable local key |
| Migrations missing | Run `manage.py migrate`; do not edit migration history casually |
| Port already in use | Run `manage.py runserver 8001` |
| OpenAPI generation error | Read the `spectacular` command output; regenerate after serializer changes |

## 12. Local security rules

1. Never put real secrets, provider keys, production database passwords or
   customer data in `.env`, fixtures, tests, screenshots or logs.
2. Never enable a real provider mode locally unless a contract, credentials and
   an approved adapter exist. The repository has no real adapter.
3. Do not expose the local development server to the internet.
4. Do not treat sandbox results as evidence of a real payment, bank ownership
   check or payout.
5. Delete local databases, media and `.env` before sharing a machine or archive.

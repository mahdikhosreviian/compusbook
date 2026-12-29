# Deployment Runbook (Draft)

> **STATUS: NOT DEPLOYED. NOT PRODUCTION-READY.**
>
> No server, database, domain, TLS certificate, secret manager, container
> registry, CI/CD pipeline or real provider was provisioned for this delivery.
> This document is a **draft runbook and gap list** for a future, separately
> approved deployment. Following it does not make the system production-ready by
> itself.

## 1. Hard gates before any deployment

Do not start a production deployment until every item is closed and signed off:

| # | Gate | Current state |
| --- | --- | --- |
| 1 | Approved payment provider with contract, refund/chargeback rules and settlement terms | **Missing** |
| 2 | Implemented and certified payment adapter (signature, replay, key rotation) | **Missing** — sandbox only |
| 3 | Approved bank-ownership-verification provider or documented manual process | **Missing** — sandbox only |
| 4 | Approved payout provider and bank integration | **Missing** — sandbox only |
| 5 | Real SMS provider for OTP (or an approved alternative) | **Missing** — console stub only |
| 6 | PostgreSQL production instance and executed PostgreSQL/concurrency test suite | **Not run** |
| 7 | Secret manager and documented key rotation | **Missing** |
| 8 | Independent security review / penetration test | **Not performed** |
| 9 | Privacy impact assessment, retention policy and user-rights process | **Missing** |
| 10 | Backup/restore and disaster-recovery exercise | **Not performed** |
| 11 | Monitoring, alerting, centralized logs and on-call ownership | **Missing** |
| 12 | Granular admin roles and dual control for financial actions | **Missing** — all staff are equal |
| 13 | Legal/accounting review of commission, refunds, payouts and tax | **Missing** |
| 14 | Domain, DNS, TLS, reverse proxy and host hardening | **Missing** |
| 15 | CI/CD with tests, dependency scanning and artifact signing | **Missing** |

Until then, the only supported runtime is local/test with sandbox providers.

## 2. Target topology (proposal, not provisioned)

```
Internet
   |
   v
Reverse proxy / load balancer (TLS, HSTS, request limits)
   |
   v
Django web process (WSGI or ASGI server, multiple workers)
   |                    \
   |                     \--> Celery worker(s) --> Redis broker
   |                     \--> Celery beat (single leader)
   v
PostgreSQL 16+ (primary, backups, monitoring)
   |
   +--> object storage for media/private documents (future; filesystem now)
   +--> secret manager (future)
   +--> log/metrics backend (future)
```

The repository does not include a production WSGI/ASGI server dependency. Choose,
pin and security-review one (for example Gunicorn or Uvicorn) as part of the
deployment project; do not assume `runserver` is acceptable in production.

## 3. Required production configuration

Start from `.env.example`; never reuse local sandbox values. Production settings
(`config.settings.production`) require:

- `DJANGO_SETTINGS_MODULE=config.settings.production`
- `DJANGO_SECRET_KEY` from a secret manager (long random value)
- `DJANGO_ALLOWED_HOSTS` (comma-separated real hosts)
- `CSRF_TRUSTED_ORIGINS` (HTTPS origins; startup fails if empty)
- `DB_ENGINE=postgresql`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`,
  `DB_PORT` (SQLite is rejected)
- `CORS_ALLOWED_ORIGINS` only for the approved frontend origins
- `PAYMENT_PROVIDER_MODE`, `BANK_VERIFICATION_PROVIDER_MODE`,
  `PAYOUT_PROVIDER_MODE` set to an approved non-sandbox mode **only after** the
  adapter exists; `sandbox` is rejected at startup
- `PAYMENT_PROVIDER_APPROVED=true` / `PAYOUT_PROVIDER_APPROVED=true` only after
  written approval
- `SMS_PROVIDER` and `SMS_PROVIDER_ENABLED=true` only with a real SMS adapter
- `IBAN_ENCRYPTION_KEY` (required by production; long random value from the
  secret manager), optional `IBAN_ENCRYPTION_KEY_FALLBACKS` during rotation, and
  `IBAN_HMAC_KEY` for keyed lookup fingerprints
- `CELERY_BROKER_URL` / `CELERY_RESULT_BACKEND` (Redis over TLS/auth in a real
  environment)
- `LOG_LEVEL=INFO` (or approved level), `APP_LOG_LEVEL=INFO`
- `EMAIL_*` settings for a real mail relay if email is used

Production settings already enable HTTPS redirect, secure cookies, HSTS,
`X-Frame-Options: DENY`, nosniff, same-origin referrer policy, COOP, and a
10-minute access token. They do **not** replace a WAF, CSP, rate limiting at the
edge, DDoS protection or host hardening.

## 4. Build and release procedure (future)

1. Build a clean artifact from a tagged commit in CI.
2. Run: `ruff check .`, `manage.py check --settings=config.settings.production`,
   `makemigrations --check --dry-run`, the full test suite, and PostgreSQL tests.
3. Scan dependencies and the container image for vulnerabilities.
4. Publish an immutable artifact with a version and checksum.
5. Provision/verify the secret manager entries; never bake secrets into the
   image.
6. Take and verify a database backup before migrations.
7. Apply migrations with a controlled release job:
   `python manage.py migrate --noinput`.
8. If legacy plaintext IBAN rows exist, run
   `python manage.py encrypt_ibans --dry-run`, review the count, then run
   `python manage.py encrypt_ibans`. Never print or export plaintext IBANs.
9. Run `python manage.py collectstatic --noinput` if serving static files from
   the app (admin CSS).
10. Start/restart web, worker, then beat; confirm a single beat instance.
11. Run post-deploy checks (§8) before enabling traffic.
12. Keep payment/payout providers **disabled** until the financial go-live gate
    is separately approved.

## 5. Database operations

- Use PostgreSQL 16+ with a dedicated application role. Do not use a superuser
  for the web process.
- Migrations must run as a release job with DDL rights; the runtime role should
  have only DML rights on the tables it needs.
- `ATOMIC_REQUESTS=False` is intentional; services manage transactions.
- Take a backup before every migration and verify restore in a non-production
  environment at least once per release cycle.
- Financial and event tables must be append-only. After migrations, run
  `scripts/postgres_append_only.sql` as the schema owner with the real runtime
  role, for example:

  ```powershell
  psql -v ON_ERROR_STOP=1 -v app_role=campusbook_app -d campusbook `
       -f scripts/postgres_append_only.sql
  ```

  The script installs update/delete/truncate triggers and revokes
  `UPDATE`/`DELETE`/`TRUNCATE` on the 13 immutable tables. The runtime role must
  not own those tables and must not be a superuser. Then run
  `scripts/postgres_append_only_verify.sql` and require every privilege flag to
  be false and both triggers to exist.

  This was **not** executed in the delivery environment (no PostgreSQL server),
  so it is a documented control, not a verified database guarantee. Do not
  revoke permissions needed by mutable state machines (for example refund
  status); the supplied list contains only append-only tables.

- Reconciliation statement files are not stored by the application; archive
  source files in an access-controlled store with a retention policy.

## 6. Static files and uploads

- `collectstatic` populates `STATIC_ROOT`; serve it through the proxy or a CDN.
- Public listing images use `MEDIA_ROOT`; verification documents use
  `PRIVATE_MEDIA_ROOT` and must never be exposed by the proxy.
- The current storage is local filesystem. A real deployment should use
  encrypted object storage with least-privilege access, lifecycle rules and
  malware scanning. This is not implemented.
- Configure upload size limits at the proxy in addition to Django limits.
- Back up media separately from the database and test restore consistency.

## 7. Background jobs

- Worker command (example, adapt to the chosen server):
  `celery -A config.celery.app worker -l info`
- Beat command (single instance only):
  `celery -A config.celery.app beat -l info`
- Tasks include reservation expiry, SUPPLIED quote expiry, sourcing offer expiry,
  daily settlement batch and daily reconciliation batch.
- Running more than one beat scheduler can duplicate periodic work. Use a leader
  election or a single dedicated beat host.
- Monitor queue depth, task failures and task duration. A missed expiry task
  leaves reservations/orders in a stale state until the next run.

## 8. Post-deploy verification

Run these checks before announcing availability:

1. `GET /api/v1/health/` returns `200` and `{"status":"ok","database":"ok"}`.
2. `/api/schema/` returns the OpenAPI document; `/api/docs/` loads.
3. A test OTP flow works with the approved SMS provider (not console).
4. Admin login works with a strong password and restricted network access.
5. Create a synthetic listing/order in a non-production environment and confirm
   the 24-hour reservation and 5% commission snapshot.
6. Confirm `GET /api/v1/admin/ledger/trial-balance/` is reachable only by staff.
7. Confirm `PAYMENT_PROVIDER_MODE`, `BANK_VERIFICATION_PROVIDER_MODE` and
   `PAYOUT_PROVIDER_MODE` are not `sandbox`/`disabled` if (and only if) a real
   provider was approved; otherwise keep them disabled and verify that payment,
   refund and payout paths return `503` without state changes.
8. Check logs for secret/OTP/IBAN leakage and for startup warnings.
9. Confirm backups, monitoring and alert delivery are active.

## 9. Rollback and incident handling

### Application rollback

- Deploy the previous immutable artifact.
- Do **not** reverse financial records or delete journal entries to "fix" data.
- Database migrations are expected to be forward-compatible; if a destructive
  migration was applied, restore from the verified pre-migration backup instead
  of improvising.

### Provider incident

1. Disable the affected provider mode (or set the approved kill switch) and
   confirm operations fail closed.
2. Do not mark payments, refunds or payouts successful manually.
3. Record affected references and reconcile against the provider statement.
4. Use `LATE_SUCCESS`, discrepancies and settlement holds; never revive an
   expired/cancelled order.
5. Communicate with affected users only through an approved process.

### Suspected secret compromise

1. Rotate `SECRET_KEY`, database credentials, provider keys and webhook secrets
   in the secret manager.
2. Invalidate sessions/tokens as required; rotate JWT signing keys with a planned
   impact.
3. Review audit logs, webhook signature failures and admin activity.
4. Preserve evidence; do not destroy logs.

### Payout/refund error

1. Stop further payouts for the affected seller/order.
2. Create a reconciliation case and a settlement hold.
3. Do not edit a paid payout; record the case and follow the manual recovery
   procedure once approved.
4. Refunds for payout-paid orders are blocked by design pending manual recovery.

## 10. Monitoring and alerting (required before go-live)

At minimum:

- HTTP 5xx rate, latency and saturation;
- database connections, replication/backup status, disk;
- Celery queue depth, task failures, beat heartbeat;
- payment webhook signature failures and late successes;
- refunds stuck in `ADMIN_APPROVED`/`FAILED`;
- payouts stuck in `PROCESSING`/`FAILED`/`ON_HOLD`;
- reconciliation discrepancies and open holds;
- admin logins and settings changes;
- secret/credential expiry.

No alerts, dashboards or on-call rotation are configured by this repository.

## 11. Backup and disaster recovery

- Encrypted automated PostgreSQL backups with point-in-time recovery where
  available.
- Separate encrypted backups for media/private documents.
- Documented RPO/RTO approved by the business.
- Restore drill at least quarterly; a backup that has never been restored is not
  verified.
- Retain financial/audit records according to the approved retention policy.
- Protect backups as sensitive data; they contain phone numbers, IBANs, identity
  documents and financial history.

## 12. Go-live checklist (financial)

- [ ] Provider contract signed and stored.
- [ ] Adapter implemented and reviewed; sandbox certification passed.
- [ ] Production `sandbox` rejection verified.
- [ ] Webhook signature/replay tests passed with the real provider.
- [ ] Refund and chargeback procedures approved and tested.
- [ ] Bank verification and payout procedures approved.
- [ ] Commission 5% / shipping-excluded / no minimum confirmed in writing.
- [ ] Ledger accounts and posting rules reviewed by an accountant.
- [ ] Reconciliation file format, cutoff and ownership agreed.
- [ ] Dual control and manual override procedure approved.
- [ ] Incident, complaint and fraud escalation paths defined.
- [ ] Privacy notice, consent and retention policy published.
- [ ] Load/soak/security tests passed.
- [ ] Rollback and restore drill passed.
- [ ] Go-live signed off by business, engineering, security and finance.

None of these boxes is checked by this delivery.

## 13. What this repository deliberately does not provide

- A production deployment or infrastructure-as-code.
- A real payment, wallet, escrow, bank, SMS or payout connection.
- A production web server dependency or process supervisor configuration.
- TLS certificates, DNS, CDN, WAF, DDoS protection or SIEM.
- Database backup automation, monitoring, alerting or on-call.
- Legal, tax, accounting or regulatory certification.
- A claim that the system is production-ready.

See `security.md`, `testing.md`, `payment-provider-integration.md`,
`bank-verification.md`, `reconciliation.md` and `accounting-ledger.md` for the
detailed gap lists.

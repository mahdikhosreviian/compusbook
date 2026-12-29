# Security

Status: implemented baseline controls for a local/test backend. This is **not**
a security certification or a production-ready assessment. No penetration test,
threat-model workshop or infrastructure review was performed.

## 1. Authentication

- Phone + password login with JWT (SimpleJWT).
- OTP flow for phone verification/login. OTP codes are 6 digits, generated with
  `secrets.randbelow`, hashed with HMAC-SHA256 + random salt using
  `SECRET_KEY`, and compared in constant time.
- OTP TTL default 300 seconds; max attempts default 5; resend cooldown default
  60 seconds; hourly cap default 5. The attempt counter is committed even for a
  wrong code, preventing brute-force retries.
- OTP plaintext is never logged. The console SMS stub deliberately discards it.
  The test profile may return `debug_code`; production hard-disables this.
- Unknown/unregistered phones receive the same generic response as known phones
  (no account enumeration via the OTP request endpoint).
- Access tokens default 15 minutes; refresh tokens 7 days with rotation and
  blacklist after rotation. Production shortens access to 10 minutes.
- Logout blacklists the submitted refresh token.
- The API does not set authentication cookies; a future frontend must decide
  where to store tokens safely. Do not put tokens in `localStorage` without a
  documented XSS review.

### Known authentication gaps

- No MFA beyond OTP; no device/session management UI.
- No account lockout beyond OTP attempt limits and DRF throttles.
- JWT signing uses HS256 with `SECRET_KEY`; key rotation is not automated.
- No refresh-token reuse detection beyond blacklist semantics.
- No email verification flow.
- `X-Forwarded-For` is trusted for audit IPs when present; a production proxy
  must be configured to strip client-supplied values.

## 2. Authorization

- Default DRF permission is `IsAuthenticated`.
- Admin endpoints use `IsAdminUser` (`is_staff=True`). There is no separate
  admin role model in this MVP.
- Object visibility:
  - orders: buyer, seller or staff;
  - refunds/disputes: order parties or staff;
  - payouts: seller only (staff via admin list);
  - bank accounts: owner or staff decision endpoints;
  - delivery: order parties or staff.
- Verified-student checks gate listing creation, C2C ordering, sourcing
  acceptance and payout account registration.
- Staff bypass of verified-student checks applies to operational endpoints, not
  to acting as a C2C buyer/seller.

### Known authorization gaps

- No fine-grained admin permissions (all staff can perform all admin actions).
- Django admin access is protected only by `is_staff`/`is_superuser`; configure
  strong admin passwords and network restrictions in any deployment.
- No object-level audit for every read; only sensitive writes are audited.

## 3. Input validation and uploads

- Phone numbers are normalized to `09XXXXXXXXX`.
- Iranian IBANs are normalized, length/checksum validated and masked in output.
- IBAN plaintext is encrypted at rest (Fernet/MultiFernet, `enc:v1:` prefix)
  with `IBAN_ENCRYPTION_KEY` from the environment/secret manager. Exact-match
  lookup uses a keyed HMAC-SHA256 fingerprint (`IBAN_HMAC_KEY` or the primary
  key with domain separation), never deterministic encryption or a raw hash.
  Legacy plaintext rows are handled by the one-time `encrypt_ibans` command.
- IBAN holder names must match the verified student name after normalization.
- Listing image uploads: max count 5, max size default 3 MiB, extension/content
  validation, randomized sanitized file names.
- Verification documents: PDF/JPEG/PNG only, max default 5 MiB, magic-byte
  check, stored in private storage outside the public media root.
- Reconciliation imports: max 5,000 rows, max 2 MiB, UTF-8 CSV with required
  headers, positive integer amounts, ISO-8601 timestamps.
- JSON request body limit: 8 MiB (`DATA_UPLOAD_MAX_MEMORY_SIZE`).

### Known upload gaps

- No antivirus/malware scanning.
- No image re-encoding or metadata stripping (EXIF may contain location data).
- No asynchronous content moderation.
- Private media is filesystem storage; production should use an object store
  with access control and encryption.

## 4. Webhooks

- Payment webhooks require HMAC-SHA256 over the exact raw body using
  `PAYMENT_SANDBOX_SECRET`.
- Sandbox timestamps must fall within a configurable window (default 600 s).
- Events are deduplicated by provider event id.
- Amount/currency must match the payment.
- Unknown references are rejected; they are never matched by amount or phone.
- Invalid signatures are audited and rejected.
- The webhook endpoint is public by necessity but has no user JWT requirement;
  signature verification is the authentication mechanism.

### Production gap

A real provider will have its own signature scheme, key rotation and replay
rules. The sandbox signature is not a template for a specific vendor.

## 5. Money and state safety

- Provider resolution happens before payment/refund/payout state mutation; when
  disabled, operations fail closed.
- Payment initiation commits a staged intent, then calls the external provider
  outside any database transaction or row lock. Timeouts become
  `INITIATION_UNKNOWN`; the stable merchant reference supports reconciliation.
- A successful payment whose payer is not the order buyer is rejected with
  `payer_mismatch` before any order or ledger side effect.
- OTP SMS delivery runs after the OTP transaction commits. A failed send
  consumes the code and is audited.
- Financial writes occur in database transactions with row locks where needed.
- Idempotency keys protect payment initiation; unique provider transaction ids
  prevent double capture.
- Late payments become `LATE_SUCCESS` and never revive orders.
- Refunds are capped and require admin approval.
- Payouts require a verified default account, one payout per order, provider
  confirmation and ledger posting.
- The ledger enforces balanced entries. Application guards block immutable
  instance/queryset updates and deletes. Database triggers/privileges are
  provided in `scripts/postgres_append_only.sql`, but were **not executed or
  verified** in the delivery environment.
- Reconciliation uses exact references and creates holds for discrepancies.

### Concurrency caveat

PostgreSQL row locks are the intended production control. The delivered test run
used SQLite, so PostgreSQL-specific concurrency behavior has **not** been
verified. See `testing.md`.

## 6. Secrets management

- No `.env` file, real secret or credential is committed.
- `DJANGO_SECRET_KEY`, database password and provider secrets come from
  environment variables. Base settings require `SECRET_KEY` and `DB_PASSWORD`
  for PostgreSQL.
- Local settings generate ephemeral values if not provided; this means local
  JWTs/OTP hashes are invalid across restarts unless a `.env` is supplied.
- Production settings require `SECRET_KEY`, `ALLOWED_HOSTS`, PostgreSQL,
  `CSRF_TRUSTED_ORIGINS` and `IBAN_ENCRYPTION_KEY`; they reject SQLite and
  sandbox providers.
- `IBAN_ENCRYPTION_KEY_FALLBACKS` is for planned decryption during rotation.
  `IBAN_HMAC_KEY` should be stored permanently or rotated with the `encrypt_ibans
  --rotate` procedure.
- `.env.example` contains placeholders only; it never contains a real key.

### IBAN key rotation

1. Generate a new random `IBAN_ENCRYPTION_KEY` (and, if rotating lookup keys, a
   new `IBAN_HMAC_KEY`).
2. Put the new encryption key first and the old key in
   `IBAN_ENCRYPTION_KEY_FALLBACKS`; keep the old HMAC key available only as long
   as the re-fingerprint operation needs it.
3. Deploy read-only: new writes use the new key; existing rows still decrypt
   through the fallback.
4. Run `python manage.py encrypt_ibans --dry-run` and review the count.
5. Run `python manage.py encrypt_ibans --rotate`. It re-encrypts and
   re-fingerprints every decryptable row and never prints plaintext.
6. Verify a sample lookup/replacement flow, then remove the old fallback key.
7. Never delete the only key that can decrypt existing rows. Losing all keys
   makes the ciphertext unrecoverable; there is no backdoor.

### Production requirements

- Use a secret manager, not a plaintext `.env` on disk.
- Rotate `SECRET_KEY` with a planned token/OTP invalidation impact.
- Store database and provider credentials with least privilege.
- Restrict who can read environment variables and logs.

## 7. Production settings baseline

`config/settings/production.py` enables:

- `DEBUG=False`
- HTTPS redirect and `SECURE_PROXY_SSL_HEADER`
- secure session/CSRF cookies, HSTS (1 year default), preload, subdomains
- `X-Frame-Options: DENY`
- `SECURE_CONTENT_TYPE_NOSNIFF`
- referrer policy `same-origin`
- cross-origin opener policy `same-origin`
- CORS credentials disabled
- sandbox providers forbidden
- OTP debug disabled
- access token lifetime 10 minutes

### Gaps not handled by settings

- No CSP header.
- No WAF, DDoS protection, bot management or API gateway.
- No centralized log/SIEM, alerting or intrusion detection.
- No TLS certificate automation or host hardening in this repo.
- No secrets rotation automation.
- No backup encryption/restore test.

## 8. Logging and audit

- `AuditLog` is append-only and records actor, action, entity, metadata, IP and
  timestamp.
- Sensitive operations audited include registration, OTP, verification
  decisions, listing/image changes, order transitions, payment initiation and
  webhook rejection, refunds, disputes, bank decisions, holds, payouts, ledger
  postings, settings changes and reconciliation.
- A logging filter redacts Iranian phone numbers and IBANs from log messages.
- Audit metadata is designed not to include OTPs, passwords, full IBANs or
  provider secrets.
- Logs go to stdout; production should ship them to an access-controlled,
  tamper-resistant store.

### Known logging gaps

- Redaction is pattern-based and only covers phones/IBANs. Do not log arbitrary
  request bodies or headers.
- No log retention policy configured.
- No alerting on repeated auth failures or webhook signature failures.

## 9. Privacy and data protection

- Collected data includes phone, name, university, student number, verification
  document, IBAN, order/transaction history and IP.
- Verification documents and IBAN are sensitive; access must be restricted.
- No data-retention or deletion workflow exists. Financial/audit records must be
  retained; personal data retention requires a legal policy.
- No consent management, privacy notice or subject-access workflow.
- No encryption at application level; rely on database/disk encryption in a
  future deployment.
- Backups may contain personal data and must be protected accordingly.

## 10. Threat model summary

| Threat | Current control | Residual risk |
| --- | --- | --- |
| Credential stuffing | Throttles, strong password validators | No MFA, no IP reputation |
| OTP brute force | Attempt cap, TTL, hashed codes | SMS interception, no device binding |
| Account enumeration | Generic OTP response | Timing differences possible |
| IDOR | Query scoping by party/owner | Missing object-level tests for every endpoint |
| Webhook forgery | HMAC + timestamp + dedupe | Sandbox only; real provider TBD |
| Double payment | Unique active payment/transaction ids | PostgreSQL concurrency unverified |
| Late payment revival | Explicit `LATE_SUCCESS` path | Manual refund still required |
| Refund abuse | Admin approval, cumulative cap | Human error, no dual control |
| Payout to wrong IBAN | Holder match, admin approval, snapshots | Bank data change after approval |
| Statement manipulation | Immutable rows, exact matching, holds | No file provenance/signature |
| Ledger tampering | Append-only app guard | DB grants not configured |
| Malicious upload | Type/size/magic checks, private storage | No AV scan |
| Secret leakage | Env-only, log redaction | No secret manager/rotation |
| Admin compromise | Staff-only endpoints | No granular roles/dual control |

## 11. Security work required before production

1. Independent threat model and penetration test.
2. Real provider security review and contract.
3. Secret manager and key rotation.
4. PostgreSQL with tested row-lock/concurrency suite.
5. Database grants enforcing append-only financial tables.
6. Centralized logging, alerting and retention.
7. Antivirus/CDR for uploads and metadata stripping.
8. Granular admin roles and dual control for money movement.
9. Privacy impact assessment, retention/deletion policy and user rights process.
10. Backup/restore and disaster-recovery exercise.
11. CSP, WAF/DDoS and proxy hardening.
12. Incident response and fraud monitoring runbooks.

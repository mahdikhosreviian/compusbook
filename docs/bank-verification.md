# Bank Account Verification

Status: workflow implemented. **No real bank or ownership-verification provider
is connected or approved.** Production fails closed. The sandbox adapter is
local/test only and never grants final approval by itself.

## 1. Why this exists

CampusBook must not send seller money to an unverified or mismatched IBAN. Bank
ownership verification is evidence for a human decision; it is not an automatic
approval.

## 2. Data model

`SellerPayoutAccount` stores:

- owner (`user`),
- encrypted `iban` ciphertext (`enc:v1:`), a keyed `iban_fingerprint` for exact
  lookup, and masked snapshot (`iban_masked_snapshot`),
- account holder name,
- bank name,
- status,
- `is_default`,
- verified timestamp/admin,
- provider success timestamp,
- last checked timestamp and rejection reason.

Statuses:

| Status | Meaning |
| --- | --- |
| `PENDING` | Registered; verification not complete |
| `VERIFIED` | Admin-approved; eligible to be default |
| `REJECTED` | Provider or admin rejected |
| `SUSPENDED` | Blocked; no new payouts may target it |
| `REPLACEMENT_PENDING` | New IBAN created as part of a replacement flow |

Supporting immutable records:

- `BankVerificationAttempt` — every provider call with status
  `STARTED/SUCCESS/FAILED/TIMEOUT/ERROR/DISABLED`.
- `PayoutVerificationEvent` — lifecycle events such as created, verification
  requested, provider success/failure, admin approved/rejected, suspended,
  default set, replacement requested.

## 3. Registration rules

1. Only a verified student (or staff) can register an account.
2. IBAN is normalized and validated. Input is masked in responses/logs.
3. The account holder name must match the verified student full name after
   normalization (case folding, whitespace collapse, Arabic character variants).
4. The same user cannot register the same IBAN twice. Deduplication uses the
   keyed fingerprint; a legacy/rotation fallback compares decrypted values.
5. A default account must be `VERIFIED` (database check). At most one default per
   user (partial unique constraint).
6. Registration does not verify the account.

## 4. Provider verification flow

`POST /api/v1/seller/bank-accounts/{uuid}/verification/`

1. Owner (or staff) requests verification.
2. A `VERIFICATION_REQUESTED` event is recorded.
3. The provider factory resolves the configured adapter. In production, a
   disabled provider raises before ownership is claimed.
4. The adapter returns a structured result. The system records an immutable
   `BankVerificationAttempt`.
5. **Provider success:** `provider_success_at` is set, a `PROVIDER_SUCCESS`
   event is recorded, and the account **stays `PENDING`** for admin review.
6. **Provider failure:** account becomes `REJECTED` with a reason and a
   `PROVIDER_FAILURE` event.
7. **Timeout/error/disabled:** account is unchanged (remains pending/rejected as
   before). The attempt is recorded as `TIMEOUT`, `ERROR` or `DISABLED`. No
   verification is inferred.

### Sandbox adapter

`SandboxBankVerificationProvider` is deterministic: the last IBAN digit decides
success (even = success, odd = failure). This is a local/test stub, not a bank
simulation. It is disabled unless `ALLOW_SANDBOX_PROVIDERS=true` and
`BANK_VERIFICATION_PROVIDER_MODE=sandbox`; production rejects sandbox mode.

## 5. Admin decision

`POST /api/v1/admin/bank-accounts/{uuid}/decision/`

- Requires staff and a note.
- Approval requires:
  - seller identity is `VERIFIED`,
  - normalized holder name matches the verified profile,
  - account is not suspended.
- Approving sets `VERIFIED`, timestamps and records the admin.
- Rejecting sets `REJECTED` with the note.
- A provider success alone never sets `VERIFIED`.

## 6. Default account

`POST /api/v1/seller/bank-accounts/{uuid}/default/`

- Only the owner can set a default.
- Only a `VERIFIED` account can be default.
- Setting a new default clears the previous default in the same transaction.
- A default account is the only account considered for settlement.

## 7. Replacement and suspension

`POST /api/v1/seller/bank-accounts/{uuid}/replace/`

1. A new account row is created with the new IBAN.
2. If the old account was `VERIFIED`, it becomes `SUSPENDED` and loses default
   status immediately.
3. The new account enters `REPLACEMENT_PENDING` and must complete verification
   and admin approval.
4. Historical `SellerPayout` rows keep their old destination snapshot; they are
   never rewritten.

`POST /api/v1/admin/bank-accounts/{uuid}/suspend/`

- Requires a note.
- Immediately clears default and blocks new payouts.
- A suspended account cannot be approved by the normal decision endpoint.

## 8. Settlement integration

`verified_default_account_for(user)` returns only a `VERIFIED` + default
account. Settlement eligibility fails if none exists. Payout snapshots copy:

- holder name,
- masked IBAN,
- bank name.

The snapshot is immutable evidence of where the money was directed.

## 9. Failure and security semantics

| Condition | Result |
| --- | --- |
| No provider configured | `ProviderDisabled`; account stays pending; attempt `DISABLED` |
| Provider timeout | Attempt `TIMEOUT`; account unchanged; no verification |
| Provider error | Attempt `ERROR`; account unchanged; no verification |
| Provider reports mismatch | `REJECTED`; event recorded |
| Provider reports match | `PENDING` + provider success timestamp; admin still required |
| Holder name mismatch | Registration/approval rejected |
| Duplicate IBAN | Rejected |
| Second default | Rejected by unique constraint/service |
| Suspended account | Cannot be default or approved |
| Admin approval without note | Rejected |

IBANs are masked in API/admin output and audit metadata. Full plaintext is
**encrypted at rest** because payout execution needs it; the key is supplied by
the environment/secret manager. Provider adapters decrypt only in memory.
Ciphertext, fingerprints and plaintext are never written to logs. Legacy rows
are encrypted with `python manage.py encrypt_ibans` (dry-run supported), and key
rotation is documented in `docs/security.md`. Database access controls and
encrypted backups are still required; application encryption does not replace
them.

## 10. Production requirements (not met)

1. Select an approved bank-verification provider (or documented manual bank
   confirmation process).
2. Implement the adapter and credentials; remove reliance on the sandbox.
3. Confirm legal permission to perform ownership checks and retain evidence.
4. Define data-retention and masking requirements for IBAN and identity data;
   provision `IBAN_ENCRYPTION_KEY`/`IBAN_HMAC_KEY` and an encrypted backup plan.
5. Add dual control for account approval if required by policy.
6. Configure monitoring for repeated failures and fraud patterns.
7. Set `BANK_VERIFICATION_PROVIDER_MODE` only after sign-off; production still
   fails closed if misconfigured.

## 11. Explicit non-claims

- No real bank account was verified.
- No bank API or open-banking connection exists.
- Provider success is not treated as a legal guarantee of ownership.
- No payout was sent to a real bank account.

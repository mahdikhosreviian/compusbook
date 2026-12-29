# Payment Provider Integration

Status: **no real payment provider is integrated, approved or enabled.** The
only implementation is a local/test sandbox. Production fails closed.

## 1. Current state

| Mode | Behavior |
| --- | --- |
| `disabled` (default) | `get_payment_provider()` raises `ProviderDisabled` before any payment row is created |
| `sandbox` | Local/test only; HMAC-signed webhooks, no real money |
| Any real/unrecognized mode | Treated as disabled until an approved adapter is implemented |
| Production `sandbox` | Rejected at startup by `config/settings/production.py` |

There is no wallet, escrow, split payment, bank connection, payout or real
settlement capability in this repository. No provider contract is assumed.

## 2. Provider contract

`apps/payments/providers/base.py` defines:

```python
class PaymentProvider(ABC):
    code: str
    def initiate(self, payment) -> InitiationResult: ...
    def verify(self, payment, *, provider_reference, amount_rial) -> VerificationResult: ...
    def refund(self, payment, refund) -> RefundResult: ...
    def verify_webhook(self, raw_body: bytes, signature: str) -> bool: ...
```

Result objects:

- `InitiationResult(provider_reference, checkout_url, status)`

`payment.provider_reference` is the CampusBook merchant reference. It is
committed **before** the adapter is called. An adapter must send this value to
the provider and, for the current sandbox/reconciliation design, return it
unchanged. The sandbox does exactly this. A real adapter that needs a separate
provider-side id must keep a webhook lookup path for the merchant reference;
otherwise an early callback cannot be reconciled.
- `VerificationResult(success, amount_rial, provider_transaction_id, message)`
- `RefundResult(success, provider_refund_id, message)`

The adapter must never claim escrow or settlement capabilities that are not
contractually guaranteed by the provider.

## 3. Initiation flow

1. Buyer sends `POST /api/v1/orders/{uuid}/payments/` with an
   `Idempotency-Key` header.
2. The service validates actor, order state, reservation/quote expiry and
   absence of another active payment.
3. `get_payment_provider()` resolves the adapter **before** creating a payment
   row. A disabled provider returns `503`-class failure and leaves no payment
   state.
4. In a short transaction, a `Payment` row is created as `INITIATED` with a
   stable merchant reference, an intent event and an audit record. The
   transaction commits before any external call.
5. The provider is called **outside** the transaction and without holding row
   locks. On success, a separate transaction stores the checkout URL and
   transitions the payment to `PENDING`.
6. A definite provider failure marks the payment `FAILED`. A timeout/unknown
   outcome marks it `INITIATION_UNKNOWN`; retry with the same idempotency key
   returns the existing intent and does not create a duplicate provider call.
7. If finalization fails after the provider accepted the request, the committed
   `INITIATED` intent remains and the API returns a reconciliation error. An
   early webhook/verification may already have moved the payment to `VERIFIED`;
   finalization never overwrites it.
8. The same idempotency key returns the existing payment if it belongs to the
   same order and actor; reuse for another operation is a conflict.

## 4. Webhook flow

`POST /api/v1/payments/webhooks/{provider}/`

1. The raw request body is read before JSON parsing.
2. The adapter verifies the signature over the exact raw bytes.
3. For the sandbox adapter, `occurred_at` must be within
   `PAYMENT_SANDBOX_WEBHOOK_TOLERANCE_SECONDS` (default 600).
4. Events are deduplicated by `(provider, provider_event_id)`.
5. The payment is located by `(provider, provider_reference)`.
6. Amount and currency must match. Mismatches are recorded as rejected events
   and never mark the order paid.
7. The service re-verifies server-side where applicable, then applies the
   success. A webhook payload alone is not sufficient evidence.
8. Invalid signatures are audited as `payment.webhook_signature_rejected` and
   rejected.

Webhook endpoint is `AllowAny` by design (provider cannot hold a user JWT), but
signature verification is mandatory.

## 5. Sandbox signing recipe

Environment:

```dotenv
ALLOW_SANDBOX_PROVIDERS=true
PAYMENT_PROVIDER_MODE=sandbox
PAYMENT_SANDBOX_SECRET=<random-local-secret>
PAYMENT_SANDBOX_WEBHOOK_TOLERANCE_SECONDS=600
```

Payload example:

```json
{
  "event_id": "evt_123",
  "provider_reference": "sbx_...",
  "status": "SUCCESS",
  "amount_rial": 1000000,
  "currency": "IRR",
  "provider_transaction_id": "sbxtxn_...",
  "occurred_at": "2026-01-01T12:00:00Z"
}
```

Signature:

```python
import hashlib, hmac
signature = hmac.new(
    secret.encode(), raw_body, hashlib.sha256
).hexdigest()
```

Send header `X-Webhook-Signature: <hex>`. A `sha256=` prefix is tolerated by the
sandbox verifier. The SDK/checkout page is **not** real; it points to
`sandbox.invalid`.

## 6. Verification and capture

- `verify_payment_server_side` calls the adapter's `verify`.
- A failed verification marks the payment `FAILED` and records a rejected event.
- A success calls `apply_successful_payment`, which:
  - locks payment and order,
  - rejects a payment whose `initiated_by` is not the order buyer
    (`payer_mismatch`) before any order/ledger side effect,
  - rejects a different provider transaction id for the same payment,
  - rejects a provider transaction id reused by another payment,
  - checks for an existing verified payment on the order,
  - transitions the order to `PAID` only if it is still payable and the
    reservation/quote is live,
  - posts the ledger capture exactly once,
  - otherwise records `LATE_SUCCESS` and alerts admins.
- Provider transaction id uniqueness is enforced by a partial unique constraint.

## 7. Refunds

- Refunds require an admin decision first.
- Only `ORIGINAL_PAYMENT` is allowed.
- The provider is resolved after approval. If disabled, the refund stays
  `ADMIN_APPROVED` and no money movement is claimed.
- A completed provider refund updates the payment/order and posts the reversal.
- If the seller payout is already `PAID`, refund processing is blocked pending
  manual recovery; the provider is not called.

## 8. Production requirements (not met yet)

Before any real integration:

1. Select a provider with a signed contract and approved use for this business.
2. Obtain written confirmation of settlement model, refunds, chargebacks, fees,
   currencies and cut-off times.
3. Implement an adapter that satisfies the contract without assuming escrow.
4. Add provider-specific signature verification, replay protection and
   certificate/key rotation.
5. Store secrets in a secret manager, never in Git or logs.
6. Obtain provider sandbox certification and complete an independent security
   review.
7. Define reconciliation file format and daily matching with the provider.
8. Define chargeback, dispute and late-settlement procedures.
9. Set `PAYMENT_PROVIDER_MODE` to the approved mode and
   `PAYMENT_PROVIDER_APPROVED=true` only after sign-off.
10. Verify that production settings reject sandbox and that all financial paths
    fail closed when the provider is unavailable.

## 9. Failure semantics

| Condition | Behavior |
| --- | --- |
| Provider disabled | No payment row; business error; fail closed |
| Provider initiation error | Payment `FAILED`, event + audit, API error |
| Provider timeout/unknown outcome | Payment `INITIATION_UNKNOWN`, stable reference retained, reconcile/retry |
| Finalization DB error after provider success | Intent retained as `INITIATED`, reconciliation error returned |
| Early callback during provider call | Callback wins; finalization does not overwrite `VERIFIED` |
| Payment payer is not the order buyer | `payer_mismatch`; no order/ledger side effect |
| Invalid webhook signature | 400/403-class error; audit; no state change |
| Stale sandbox webhook | Rejected; no state change |
| Unknown reference | Rejected; no auto-attach |
| Amount mismatch | Rejected event; no capture |
| Duplicate webhook event | Idempotent response; no double capture |
| Duplicate successful payment | `LATE_SUCCESS`; admin alert; no order revival |
| Late success after expiry | `LATE_SUCCESS`; no revival; refund path only |
| Provider verification failure | Payment `FAILED`, no ledger capture |

## 10. Explicit non-claims

- No real payment was processed.
- No escrow, wallet, split payment or marketplace settlement is claimed.
- No PCI DSS scope assessment was performed.
- No bank or PSP connection exists.
- The sandbox is not a simulator of a specific vendor's production behavior.

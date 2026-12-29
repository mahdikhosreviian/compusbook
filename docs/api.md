# CampusBook API Guide

The generated contract is [`openapi.yaml`](openapi.yaml). Interactive docs are
served at `/api/docs/` and the schema at `/api/schema/` when the Django app is
running. This guide covers conventions and the endpoint catalog; the OpenAPI
file is authoritative for request/response fields.

## 1. Base URL and versioning

- All business endpoints: `/api/v1/`
- Health: `/api/v1/health/`
- OpenAPI JSON/YAML: `/api/schema/`
- Swagger UI: `/api/docs/`
- Django admin: `/admin/`

The API is versioned in the path. No breaking change may be made in-place.

## 2. Authentication

JWT Bearer tokens from `django-rest-framework-simplejwt`.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/v1/auth/register/` | Register with phone/password/profile basics |
| POST | `/api/v1/auth/request-otp/` | Request a login/verification OTP |
| POST | `/api/v1/auth/verify-otp/` | Verify OTP; may return tokens depending on flow |
| POST | `/api/v1/auth/token/` | Obtain access/refresh token with phone + password |
| POST | `/api/v1/auth/token/refresh/` | Rotate refresh token |
| POST | `/api/v1/auth/logout/` | Blacklist refresh token |

Send `Authorization: Bearer <access_token>` for authenticated endpoints.

Access tokens are short-lived (15 minutes by default; 10 minutes in the
production profile). Refresh tokens rotate and old tokens are blacklisted.

## 3. Error envelope

All handled API errors return:

```json
{
  "error": {
    "code": "machine_readable_code",
    "message": "Human-readable explanation."
  }
}
```

Validation errors use the same envelope with a `details` object where available.
HTTP status codes follow the usual meaning: 400 validation/business rule, 401
unauthenticated, 403 permission/verified-student failure, 404 not found,
409 state/idempotency conflict, 429 throttled, 503 provider unavailable/disabled.

## 4. Pagination, filtering and ordering

- Page-number pagination: `?page=1&page_size=20` (maximum 100).
- List endpoints support declared `filterset_fields`, `search_fields` and
  `ordering_fields`; see the OpenAPI parameters per endpoint.
- Ordering uses `?ordering=field` or `?ordering=-field`.

## 5. Idempotency

Money-moving requests require an `Idempotency-Key` header:

- payment initiation: `POST /api/v1/orders/{uuid}/payments/`
- refund request: `POST /api/v1/orders/{uuid}/refund-requests/` (a key is
  generated if omitted, but clients should send one)

Keys must be 8–128 characters. Reusing a key for a different order/actor is a
409 conflict. Provider webhooks are deduplicated by provider event id.

## 6. Endpoint catalog

### 6.1 Accounts and student verification

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET/PATCH | `/api/v1/users/me/` | authenticated | Own user record |
| GET/PATCH | `/api/v1/students/me/` | authenticated | Own student profile |
| POST | `/api/v1/students/verification-requests/` | authenticated | Submit verification document/request |
| GET | `/api/v1/students/verification-status/` | authenticated | Current verification status |
| GET | `/api/v1/admin/student-verifications/` | staff | List verification requests |
| POST | `/api/v1/admin/student-verifications/{id}/review/` | staff | Approve/reject verification |

### 6.2 Universities and catalog

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET/POST | `/api/v1/universities/` | public read, staff write | List/create universities |
| GET/POST | `/api/v1/categories/` | public read, staff write | List/create categories |
| GET/POST | `/api/v1/books/` | public read, staff write | List/create books |
| GET/POST | `/api/v1/book-editions/` | public read, staff write | List/create editions |
| GET/PATCH/PUT/DELETE | `/api/v1/universities/{id}/`, `/categories/{id}/`, `/books/{id}/`, `/book-editions/{id}/` | public read, staff write | Standard model viewset detail actions |

Catalog and university writes are staff-only (`IsAdminOrReadOnly`). The Django
admin is available for the same data.

### 6.3 Listings

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/v1/listings/` | public | Browse active listings |
| POST | `/api/v1/listings/` | verified student | Create draft listing |
| GET | `/api/v1/listings/{id}/` | public | Listing detail |
| PATCH | `/api/v1/listings/{id}/` | owner | Update draft/active listing |
| POST | `/api/v1/listings/{id}/publish/` | owner | Publish draft |
| POST | `/api/v1/listings/{id}/images/` | owner | Upload image |
| DELETE | `/api/v1/listings/{id}/images/{image_id}/` | owner | Deactivate image |
| POST | `/api/v1/listings/{id}/mark-unavailable/` | owner | Mark unavailable |
| POST | `/api/v1/listings/{id}/report/` | authenticated | Report listing |
| GET | `/api/v1/listings/{id}/reservation-status/` | public | Reservation state |

Listings have no hard delete in the API; removal is a status change
(`mark-unavailable` / admin removal).

### 6.4 Orders, payments and deliveries

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/v1/orders/` | authenticated | Own orders (buyer or seller) |
| POST | `/api/v1/orders/` | verified student | Create C2C order from listing |
| GET | `/api/v1/orders/{uuid}/` | party | Order detail |
| POST | `/api/v1/orders/{uuid}/cancel-request/` | party | Cancel an unpaid order immediately, or open a cancellation request after payment |
| POST | `/api/v1/orders/{uuid}/confirm-delivery/` | buyer only | Confirm in-person receipt and complete the order |
| POST | `/api/v1/orders/{uuid}/payments/` | buyer | Stage an intent, then call the provider (Idempotency-Key) |
| GET | `/api/v1/payments/{uuid}/` | payer/admin | Payment detail |
| POST | `/api/v1/payments/webhooks/{provider}/` | signed provider | Payment webhook |
| POST | `/api/v1/payments/{uuid}/verify/` | staff | Server-side verification |
| GET | `/api/v1/deliveries/{id}/` | party/admin | Delivery confirmation detail |

Delivery confirmation uses the `confirm-delivery` order action and is restricted
to the buyer. Sellers and administrators may read the confirmation record, but
cannot complete an order on the buyer's behalf. Buyer confirmation sets
`completed_at` and starts settlement eligibility; there is no separate
seller/admin completion step. Only in-person handover is enabled. The read-only
delivery endpoint is listed above.

### 6.5 Refunds, disputes and cancellations (admin)

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| POST | `/api/v1/orders/{uuid}/refund-requests/` | buyer | Request refund |
| GET | `/api/v1/refunds/` | party | Own refunds |
| GET | `/api/v1/refunds/{uuid}/` | party | Refund detail |
| GET | `/api/v1/admin/refunds/` | staff | All refunds |
| POST | `/api/v1/admin/refunds/{uuid}/decision/` | staff | Approve/reject |
| POST | `/api/v1/admin/refunds/{uuid}/process/` | staff | Attempt provider refund |
| POST | `/api/v1/admin/orders/{uuid}/full-refund/` | staff | Create+approve full refund |
| GET | `/api/v1/disputes/` | party | Own disputes |
| GET | `/api/v1/disputes/{uuid}/` | party | Dispute detail |
| POST | `/api/v1/orders/{uuid}/disputes/` | party | Open dispute |
| POST | `/api/v1/disputes/{uuid}/actions/` | party | Add comment/evidence action |
| GET | `/api/v1/admin/disputes/` | staff | All disputes |
| POST | `/api/v1/admin/disputes/{uuid}/resolve/` | staff | Resolve/reject |
| GET | `/api/v1/admin/cancellation-requests/` | staff | List cancellation requests |
| POST | `/api/v1/admin/cancellation-requests/{id}/decision/` | staff | Approve/reject |

### 6.6 Bank accounts and settlement

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET/POST | `/api/v1/seller/bank-accounts/` | verified seller | List/register IBAN |
| POST | `/api/v1/seller/bank-accounts/{uuid}/verification/` | owner | Request provider check |
| POST | `/api/v1/seller/bank-accounts/{uuid}/default/` | owner | Set verified default |
| POST | `/api/v1/seller/bank-accounts/{uuid}/replace/` | owner | Replace IBAN |
| GET | `/api/v1/admin/bank-accounts/` | staff | List accounts |
| POST | `/api/v1/admin/bank-accounts/{uuid}/decision/` | staff | Approve/reject |
| POST | `/api/v1/admin/bank-accounts/{uuid}/suspend/` | staff | Suspend |
| GET | `/api/v1/seller/payouts/` | seller | Own payouts |
| GET | `/api/v1/seller/payouts/{uuid}/` | seller | Payout detail |
| GET/POST | `/api/v1/admin/settlement-batches/` | staff | List/create daily batch |
| GET | `/api/v1/admin/settlement-batches/{uuid}/` | staff | Batch detail |
| POST | `/api/v1/admin/settlement-batches/{uuid}/finalize/` | staff | Finalize batch |
| GET | `/api/v1/admin/payouts/` | staff | List payouts |
| POST | `/api/v1/admin/payouts/{uuid}/process/` | staff | Send payout to provider |
| GET | `/api/v1/admin/settlement-holds/` | staff | List holds |
| POST | `/api/v1/admin/settlement-holds/{uuid}/release/` | staff | Release hold |

### 6.7 Ledger and reconciliation

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/v1/admin/ledger/accounts/` | staff | Chart of accounts |
| GET | `/api/v1/admin/ledger/trial-balance/` | staff | Trial balance |
| GET | `/api/v1/admin/ledger/journal-entries/` | staff | Journal entries |
| GET | `/api/v1/admin/ledger/journal-entries/{uuid}/` | staff | Entry + lines |
| GET/POST | `/api/v1/admin/reconciliation-batches/` | staff | List/create batch |
| POST | `/api/v1/admin/reconciliation-batches/dry-run/` | staff | Analyze without writes |
| GET | `/api/v1/admin/reconciliation-batches/{uuid}/` | staff | Batch detail |
| POST | `/api/v1/admin/reconciliation-batches/{uuid}/import/` | staff | Import JSON rows |
| POST | `/api/v1/admin/reconciliation-batches/{uuid}/import-csv/` | staff | Import CSV file |
| POST | `/api/v1/admin/reconciliation-batches/{uuid}/run/` | staff | Run matching |
| GET | `/api/v1/admin/discrepancies/` | staff | List discrepancies |
| GET | `/api/v1/admin/discrepancies/{uuid}/` | staff | Detail + actions |
| POST | `/api/v1/admin/discrepancies/{uuid}/status/` | staff | Change status/note |
| GET | `/api/v1/admin/external-transactions/` | staff | Immutable imported rows |

### 6.8 Sourcing, notifications, settings, audit

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET/POST | `/api/v1/book-requests/` | verified student | Own demand requests |
| GET | `/api/v1/book-requests/{id}/` | owner | Detail |
| POST | `/api/v1/book-requests/{id}/cancel/` | owner | Cancel request |
| GET | `/api/v1/sourcing-offers/` | authenticated | Offers for own requests |
| POST | `/api/v1/sourcing-offers/{id}/accept/` | verified student | Create SUPPLIED order |
| GET | `/api/v1/admin/book-requests/` | staff | All requests |
| GET/POST | `/api/v1/admin/sourcing-offers/` | staff | List/create offers |
| GET/PATCH | `/api/v1/admin/sourcing-offers/{id}/` | staff | Offer detail |
| GET/POST | `/api/v1/admin/suppliers/` | staff | Supplier CRUD |
| GET/POST | `/api/v1/admin/supplier-purchases/` | staff | List/create purchases |
| GET | `/api/v1/admin/supplier-purchases/{id}/` | staff | Purchase detail |
| POST | `/api/v1/admin/supplier-purchases/{id}/receive/` | staff | Mark received |
| POST | `/api/v1/admin/supplier-purchases/{id}/costs/` | staff | Update costs |
| POST | `/api/v1/admin/supplier-purchases/{id}/fail/` | staff | Mark supply failure |
| GET | `/api/v1/admin/inventory/` | staff | Inventory list |
| GET | `/api/v1/admin/inventory/{id}/` | staff | Inventory detail |
| POST | `/api/v1/admin/inventory/{id}/status/` | staff | Change status |
| GET | `/api/v1/notifications/` | authenticated | Own notifications |
| GET | `/api/v1/notifications/unread-count/` | authenticated | Unread count |
| POST | `/api/v1/notifications/{id}/read/` | owner | Mark one read |
| POST | `/api/v1/notifications/read-all/` | authenticated | Mark all read |
| GET | `/api/v1/admin/settings/` | staff | All settings |
| GET/PATCH | `/api/v1/admin/settings/{key}/` | staff | Read/update one setting |
| GET | `/api/v1/admin/audit-logs/` | staff | Audit list |
| GET | `/api/v1/admin/audit-logs/{id}/` | staff | Audit detail |
| GET | `/api/v1/health/` | public | Liveness + database probe |

## 7. Webhook contract (sandbox)

`POST /api/v1/payments/webhooks/sandbox/`

Headers:

- `X-Webhook-Signature: <hex HMAC-SHA256 signature>`
- Body is raw JSON; the signature is computed over the exact raw body with
  `PAYMENT_SANDBOX_SECRET`.

Payload fields: `event_id`, `provider_reference`, `status`, `amount_rial`,
`currency`, `provider_transaction_id`, `occurred_at`.

The sandbox signature helper is documented in
`payment-provider-integration.md`. Invalid signatures, stale timestamps, unknown
references and amount mismatches are rejected and audited.

## 8. Status codes specific to this API

| Code | Meaning |
| --- | --- |
| `401` | Missing/invalid/expired JWT |
| `403` | Role, ownership or verified-student failure |
| `404` | Object not found or not visible to the caller |
| `409` | Invalid lifecycle transition, active payment, idempotency conflict, hold |
| `422` | Not used; validation is reported as 400 |
| `429` | Throttle exceeded |
| `503` | Provider disabled/unavailable or database health failure |

## 9. API change policy

- Additive fields are allowed in a minor release.
- Removing/renaming fields, changing status values, or changing financial
  semantics requires a new path version and a migration plan.
- The OpenAPI document must be regenerated and reviewed for every API change.

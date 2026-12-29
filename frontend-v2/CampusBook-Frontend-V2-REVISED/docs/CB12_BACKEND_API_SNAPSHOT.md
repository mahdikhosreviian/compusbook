# Snapshot مسیرهای API بک‌اند CampusBook — CB-12

**تاریخ فایل مرجع:** 2026-12-09  
**منبع:** `CampusBook_Backend_Source_CB12.zip` موجود در Library کاربر  
**SHA-256 مرجع:** `8ebf37a9c4b4e44fe63116f1caac0bab4a94c899da16795d4608cf1b78c8d725`

> این فقط snapshot است، نه تضمین وضعیت بک‌اند فعلی روی سیستم کاربر. OpenCode باید پوشه واقعی بک‌اند را بازبینی کند و schema/Swagger، urls، views، serializers، permissions، tests و provider configuration را از همان کد استخراج کند. این فایل را برای ساخت endpoint جدید یا تغییر بک‌اند استفاده نکن.

## Base URL در snapshot

- API root: `/api/v1/`
- Health: `/api/v1/health/`
- OpenAPI schema: `/api/schema/`
- Swagger UI: `/api/docs/`

## مسیرهای قابل مشاهده در URL configuration

### Auth
- `POST /api/v1/auth/register/`
- `POST /api/v1/auth/request-otp/`
- `POST /api/v1/auth/verify-otp/`
- `POST /api/v1/auth/token/`
- `POST /api/v1/auth/token/refresh/`
- `POST /api/v1/auth/logout/`

### Account / student verification
- `GET/PATCH? /api/v1/users/me/` — methodها را از View واقعی تأیید کن.
- `/api/v1/students/me/`
- `/api/v1/students/verification-requests/`
- `/api/v1/students/verification-status/`
- `/api/v1/admin/student-verifications/`
- `/api/v1/admin/student-verifications/{id}/review/`

### University / catalog / listings / orders
- Router prefixes: `/api/v1/universities/`, `/api/v1/categories/`, `/api/v1/books/`, `/api/v1/book-editions/`, `/api/v1/listings/`, `/api/v1/orders/`.
- Listing و Order از DRF Router هستند؛ actionها و HTTP methodهای واقعی را از ViewSet استخراج کن.
- `GET /api/v1/listings/{id}/reservation-status/` (در URL با int pk تعریف شده است.)

### Sourcing / SUPPLIED
- `/api/v1/book-requests/`
- `/api/v1/book-requests/{id}/`
- `/api/v1/book-requests/{id}/cancel/`
- `/api/v1/sourcing-offers/`
- `/api/v1/sourcing-offers/{id}/accept/`
- Admin: `/api/v1/admin/book-requests/`, `/api/v1/admin/sourcing-offers/`, `/api/v1/admin/sourcing-offers/{id}/`, `/api/v1/admin/supplier-purchases/`, `/api/v1/admin/supplier-purchases/create/`, `/api/v1/admin/supplier-purchases/{id}/`, `/api/v1/admin/supplier-purchases/{id}/receive/`, `/api/v1/admin/supplier-purchases/{id}/costs/`, `/api/v1/admin/supplier-purchases/{id}/fail/`, `/api/v1/admin/inventory/`, `/api/v1/admin/inventory/{id}/`, `/api/v1/admin/inventory/{id}/status/`.

### Payments / refunds / disputes / delivery
- `POST /api/v1/orders/{uuid}/payments/`
- `/api/v1/payments/{uuid}/`, `/api/v1/payments/{uuid}/verify/`
- `/api/v1/payments/webhooks/{provider}/` (webhook route؛ از مرورگر صدا نزن.)
- `/api/v1/orders/{uuid}/refund-requests/`
- `/api/v1/refunds/`, `/api/v1/refunds/{uuid}/`
- Admin: `/api/v1/admin/refunds/`, `/api/v1/admin/refunds/{uuid}/decision/`, `/api/v1/admin/refunds/{uuid}/process/`, `/api/v1/admin/orders/{uuid}/full-refund/`
- `/api/v1/orders/{uuid}/disputes/`, `/api/v1/disputes/`, `/api/v1/disputes/{uuid}/`, `/api/v1/disputes/{uuid}/actions/`
- Admin: `/api/v1/admin/disputes/`, `/api/v1/admin/disputes/{uuid}/resolve/`
- `/api/v1/deliveries/{id}/`

### Seller bank / payout / notification
- `/api/v1/seller/bank-accounts/`
- `/api/v1/seller/bank-accounts/{uuid}/verification/`
- `/api/v1/seller/bank-accounts/{uuid}/default/`
- `/api/v1/seller/bank-accounts/{uuid}/replace/`
- `/api/v1/seller/payouts/`, `/api/v1/seller/payouts/{uuid}/`
- `/api/v1/notifications/`, `/api/v1/notifications/unread-count/`, `/api/v1/notifications/read-all/`, `/api/v1/notifications/{id}/read/`

### Admin finance / audit / settings
- `/api/v1/admin/settlement-batches/`, `/api/v1/admin/settlement-batches/{uuid}/`, `/api/v1/admin/settlement-batches/{uuid}/finalize/`
- `/api/v1/admin/payouts/`, `/api/v1/admin/payouts/{uuid}/process/`
- `/api/v1/admin/settlement-holds/`, `/api/v1/admin/settlement-holds/{uuid}/release/`
- `/api/v1/admin/ledger/accounts/`, `/api/v1/admin/ledger/trial-balance/`, `/api/v1/admin/ledger/journal-entries/`, `/api/v1/admin/ledger/journal-entries/{uuid}/`
- `/api/v1/admin/reconciliation-batches/`, `/api/v1/admin/reconciliation-batches/dry-run/`, `/api/v1/admin/reconciliation-batches/{uuid}/`, `/api/v1/admin/reconciliation-batches/{uuid}/import/`, `/api/v1/admin/reconciliation-batches/{uuid}/import-csv/`, `/api/v1/admin/reconciliation-batches/{uuid}/run/`, `/api/v1/admin/discrepancies/`, `/api/v1/admin/discrepancies/{uuid}/`, `/api/v1/admin/discrepancies/{uuid}/status/`, `/api/v1/admin/external-transactions/`
- `/api/v1/admin/settings/`, `/api/v1/admin/settings/{key}/`
- `/api/v1/admin/audit-logs/`, `/api/v1/admin/audit-logs/{id}/`

## Gaps observed in this CB-12 URL snapshot

در `config.api_urls` و URL modules این snapshot، route module مشخصی برای موارد زیر دیده نشد:

- چت عمومی
- چت خصوصی سفارش‌ها و Owner-only audited inspection
- تیکت پشتیبانی
- wishlist/favorites
- پروفایل عمومی کاربر و review/rating
- مدیریت نشست‌های کاربر

این مشاهده به معنی نبود قطعی این قابلیت‌ها در بک‌اند محلی فعلی نیست؛ OpenCode باید نسخه محلی را بررسی کند. اگر همچنان endpoint وجود نداشت، فرانت نباید mock یا localStorage را به‌عنوان قابلیت واقعی جا بزند؛ dependency report لازم است.

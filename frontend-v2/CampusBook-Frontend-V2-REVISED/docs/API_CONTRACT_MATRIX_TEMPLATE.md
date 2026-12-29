# API Contract Matrix — CampusBook Frontend V2

بازبینی نهایی: **2026-12-11**  
منبع حقیقت: `config/api_urls.py` و URL moduleهای `apps/*/urls*.py` در بک‌اند محلی، به‌همراه serializer/view/permission همان app.  
نگاشت فرانت: `src/api/endpoints.ts` و `src/api/types.ts`.  
Base URL: `/api/v1`  
احراز هویت: JWT Bearer (`Authorization: Bearer <access>`)، توکن از `POST /auth/token/`.  
Pagination: DRF PageNumberPagination با `count`, `next`, `previous`, `results`؛ `PAGE_SIZE=20`؛ کلاینت تا `page_size=100` درخواست می‌دهد.  
Error envelope: `{"error":{"code":"...","message":"...","details":...}}`.

## Auth / Account / Student

| UI capability | Exact URL | Method | Request fields | Response fields | Auth / permission | Pagination / status | Evidence | Status |
|---|---|---|---|---|---|---|---|---|
| ورود با رمز | `/api/v1/auth/token/` | POST | `phone`, `password` | `access`, `refresh`, `user` | عمومی؛ فقط کاربر با phone تأییدشده | خطاهای 401/403 طبق envelope | `authApi.login`، تست UI لاگین در `qa-report.json` | ✅ متصل |
| درخواست OTP | `/api/v1/auth/request-otp/` | POST | `phone`, `purpose="LOGIN"` | `detail`, `debug_code` (فقط dev), `expires_in`, `phone_masked` | عمومی؛ throttle `otp` | کد در محیط preview برمی‌گردد؛ production باید SMS provider داشته باشد | `authApi.requestOtp`، صفحه `/auth` | ✅ متصل |
| تأیید OTP | `/api/v1/auth/verify-otp/` | POST | `phone`, `code`, `purpose="LOGIN"` | `access`, `refresh`, `user` | عمومی؛ throttle `otp` | کد منقضی/اشتباه → خطا | `authApi.verifyOtp`، `/auth` | ✅ متصل |
| ثبت‌نام | `/api/v1/auth/register/` | POST | `phone`, `password`, `password_confirm`, `full_name`, `university`, `student_number` | `user`, `profile`, `detail` | عمومی؛ throttle `auth` | ثبت‌نام توکن نمی‌دهد؛ سپس OTP/LOGIN لازم است | `authApi.register`، `/auth?mode=register` | ✅ متصل |
| پروفایل من | `/api/v1/users/me/` | GET/PATCH | `full_name`, `email` (PATCH) | `id`, `phone`, `full_name`, `email`, `is_phone_verified`, `is_staff`, `profile_status`, `university` | کاربر واردشده | — | `authApi.me/updateMe`، `/account` | ✅ متصل |
| تغییر رمز | `/api/v1/auth/password/change/` | POST | `current_password`, `new_password`, `new_password_confirm` | `access`, `refresh`, `detail` | کاربر واردشده | پس از تغییر، توکن‌های جدید برمی‌گردند | `authApi.changePassword`، `/account` | ✅ متصل |
| خروج | `/api/v1/auth/logout/` | POST | `refresh` | 204 | کاربر واردشده | refresh باید معتبر باشد | `authApi.logout`، account menu | ✅ متصل |
| پروفایل دانشجویی | `/api/v1/students/me/` | GET/PATCH | `full_name`, `student_number` (PATCH) | `id`, `phone`, `full_name`, `student_number`, `university`, `verification_status`, `verified_at`, `rejection_reason` | کاربر واردشده | — | `authApi.studentMe/updateStudentMe`، `/account` | ✅ متصل |
| وضعیت تأیید | `/api/v1/students/verification-status/` | GET | — | `verification_status`, `latest_request` | کاربر واردشده | `UNVERIFIED / PENDING / VERIFIED` | `authApi.verificationStatus`، `/account/verification` | ✅ متصل |
| ارسال مدرک تأیید | `/api/v1/students/verification-requests/` | POST multipart | `document` (File), `note` | `VerificationRequest` | کاربر واردشده؛ throttle `sensitive` | `PENDING / APPROVED / REJECTED` | `authApi.submitVerification`، `/account/verification` | ✅ متصل |

## Catalog / University

| UI capability | Exact URL | Method | Request fields | Response fields | Auth / permission | Pagination / status | Evidence | Status |
|---|---|---|---|---|---|---|---|---|
| دسته‌بندی‌ها | `/api/v1/categories/` | GET | `is_active=true`, `page_size`, `ordering=sort_order` | `id`, `name`, `slug`, `parent`, `is_active`, `sort_order` | عمومی | PageNumberPagination | `catalogApi.categories`، `/catalog` | ✅ متصل |
| کتاب‌ها | `/api/v1/books/` | GET | `is_active=true`, `search`, `category`, `ordering`, `page`, `page_size` | `id`, `title`, `author`, `isbn`, `category`, `description`, `language`, `editions` | عمومی | PageNumberPagination | `catalogApi.books`، `/catalog`، `/search` | ✅ متصل |
| جزئیات کتاب | `/api/v1/books/{id}/` | GET | — | `Book` + `editions[]` | عمومی | id عددی؛ backend slug ندارد | `catalogApi.book`، `/books/15` | ✅ متصل |
| نسخه‌ها | `/api/v1/book-editions/` | GET | `is_active=true`, `book`, `page_size` | `id`, `book`, `book_title`, `publisher`, `edition_number`, `print_year`, `language`, `page_count`, `isbn`, `cover_type` | عمومی | PageNumberPagination | `catalogApi.editions`، book detail / listing form | ✅ متصل |
| جزئیات نسخه | `/api/v1/book-editions/{id}/` | GET | — | `BookEdition` | عمومی | — | `catalogApi.edition` | ✅ متصل |
| دانشگاه‌ها | `/api/v1/universities/` | GET | `is_active=true`, `page_size=100` | `id`, `name`, `city`, `is_active` | عمومی | PageNumberPagination | `universitiesApi.list`، فرم ثبت‌نام/پروفایل | ✅ متصل |

## Listings (C2C)

| UI capability | Exact URL | Method | Request fields | Response fields | Auth / permission | Pagination / status | Evidence | Status |
|---|---|---|---|---|---|---|---|---|
| فهرست آگهی‌ها | `/api/v1/listings/` | GET | `status=ACTIVE`, `book_edition`, `book_edition__book`, `ordering`, `page_size` | `Listing` + `seller`, `book_edition`, `images` | عمومی برای ACTIVE؛ فیلترهای owner نیازمند توکن | PageNumberPagination؛ `DRAFT / ACTIVE / RESERVED / SOLD / REMOVED` | `listingsApi.list`، `/catalog`، `/discover` | ✅ متصل |
| جزئیات آگهی | `/api/v1/listings/{id}/` | GET | — | `Listing` کامل + تصاویر واقعی | عمومی | — | `listingsApi.detail`، `/listings/20` | ✅ متصل |
| ساخت آگهی | `/api/v1/listings/` | POST | `book_edition`, `condition`, `description`, `defects_description`, `price_rial` | `Listing` (DRAFT) | فقط دانشجوی تأییدشده؛ gate سمت سرور | `NEW / LIKE_NEW / GOOD / FAIR / POOR` | `listingsApi.create`، `/seller/listings/new` | ✅ متصل |
| ویرایش آگهی | `/api/v1/listings/{id}/` | PATCH | `condition`, `description`, `defects_description`, `price_rial` | `Listing` | صاحب آگهی | — | `listingsApi.update`، `/seller/listings/:id` | ✅ متصل |
| انتشار | `/api/v1/listings/{id}/publish/` | POST | — | `Listing` | صاحب آگهی + تأیید دانشجویی | DRAFT → ACTIVE | `listingsApi.publish` | ✅ متصل |
| ناموجود کردن | `/api/v1/listings/{id}/mark-unavailable/` | POST | — | `Listing` | صاحب آگهی | ACTIVE → REMOVED (طبق backend) | `listingsApi.markUnavailable` | ✅ متصل |
| آپلود تصویر | `/api/v1/listings/{id}/images/` | POST multipart | `image`, `is_primary`, `sort_order` | `id`, `image`, `is_primary` | صاحب آگهی | حداکثر/اعتبارسنجی تصویر سمت سرور | `listingsApi.uploadImage` | ✅ متصل |
| حذف تصویر | `/api/v1/listings/{id}/images/{imageId}/` | DELETE | — | 204 | صاحب آگهی | — | `listingsApi.deleteImage` | ✅ متصل |
| گزارش آگهی | `/api/v1/listings/{id}/report/` | POST | `reason`, `description` | نتیجه گزارش | کاربر واردشده | `WRONG_INFO / FRAUD / PROHIBITED / OTHER` | `listingsApi.report`، `/listings/20` | ✅ متصل |

## Orders / Payments / Refunds / Disputes

| UI capability | Exact URL | Method | Request fields | Response fields | Auth / permission | Pagination / status | Evidence | Status |
|---|---|---|---|---|---|---|---|---|
| فهرست سفارش‌ها | `/api/v1/orders/` | GET | `status`, `ordering`, `page_size` | `Order[]` با `buyer`, `seller`, `item`, مبالغ، وضعیت | کاربر؛ فقط سفارش‌های مرتبط | PageNumberPagination؛ `PENDING / ACCEPTED / AWAITING_PAYMENT / PAID / ...` | `ordersApi.list`، `/account/orders` | ✅ متصل |
| جزئیات سفارش | `/api/v1/orders/{uuid}/` | GET | — | `Order` کامل + timeline/payment | خریدار/فروشنده همان سفارش یا admin | — | `ordersApi.detail`، `/account/orders/:id` | ✅ متصل |
| ساخت سفارش C2C | `/api/v1/orders/` | POST | `listing` | `Order` (مستقیماً `AWAITING_PAYMENT`) | خریدار واردشده؛ listing باید ACTIVE باشد | پذیرش فروشنده در API وجود ندارد | `ordersApi.create`، checkout | ✅ متصل |
| درخواست لغو | `/api/v1/orders/{uuid}/cancel-request/` | POST | `reason` | `order`, `cancellation_request` | خریدار/فروشنده همان سفارش | بسته به وضعیت سفارش | `ordersApi.cancelRequest` | ✅ متصل |
| تأیید تحویل | `/api/v1/orders/{uuid}/confirm-delivery/` | POST | `note` | `order`, `delivery`, `created` | خریدار همان سفارش | فقط وضعیت مجاز | `ordersApi.confirmDelivery` | ✅ متصل |
| شروع پرداخت | `/api/v1/orders/{uuid}/payments/` | POST | `{}` + `Idempotency-Key` | `Payment` | خریدار همان سفارش | provider sandbox؛ fail-closed | `ordersApi.initiatePayment`، checkout | ✅ متصل |
| جزئیات پرداخت | `/api/v1/payments/{uuid}/` | GET | — | `Payment` + `checkout_url`, `status`, `failure_reason` | خریدار/فروشنده مرتبط یا admin | `INITIATED / PENDING / SUCCESS / FAILED / ...` | `paymentsApi.detail` | ✅ متصل |
| تأیید پرداخت (admin) | `/api/v1/payments/{uuid}/verify/` | POST | — | `Payment` | admin/staff | فقط با تنظیمات provider معتبر؛ در sandbox موفقیت واقعی ادعا نمی‌شود | `adminApi.verifyPayment`، `/admin/payments` | ✅ متصل (fail-closed) |
| فهرست بازپرداخت | `/api/v1/refunds/` | GET | `page_size`, `ordering` | `Refund[]` | کاربر؛ فقط مرتبط | PageNumberPagination | `refundsApi.list` | ✅ متصل |
| درخواست بازپرداخت | `/api/v1/orders/{uuid}/refund-requests/` | POST | `amount_rial`, `reason` | `Refund` | خریدار/فروشنده مرتبط | فقط سفارش پرداخت‌شده؛ وضعیت `REQUESTED` | `refundsApi.request` | ✅ متصل |
| فهرست اختلاف‌ها | `/api/v1/disputes/` | GET | `page_size` | `Dispute[]` | کاربر مرتبط | PageNumberPagination | `disputesApi.list` | ✅ متصل |
| ایجاد اختلاف | `/api/v1/orders/{uuid}/disputes/` | POST | `reason`, `description` | `Dispute` | خریدار/فروشنده مرتبط | `FRAUD / HIDDEN_DEFECT / NON_DELIVERY / BREACH / OTHER` | `disputesApi.create` | ✅ متصل |

## Sourcing / Notifications / Seller Finance

| UI capability | Exact URL | Method | Request fields | Response fields | Auth / permission | Pagination / status | Evidence | Status |
|---|---|---|---|---|---|---|---|---|
| درخواست تأمین | `/api/v1/book-requests/` | GET/POST | `title`, `author`, `isbn`, `edition_notes`, `max_budget_rial` | `BookRequest` | فقط دانشجوی تأییدشده برای ساخت؛ مشاهده مرتبط | `OPEN / QUOTED / ACCEPTED / CANCELLED` | `sourcingApi.requests/createRequest`، `/sourcing` | ✅ متصل |
| لغو درخواست تأمین | `/api/v1/book-requests/{id}/cancel/` | POST | `reason` | `BookRequest` | صاحب درخواست | only OPEN/QUOTED | `sourcingApi.cancelRequest` | ✅ متصل |
| پیشنهادهای تأمین | `/api/v1/sourcing-offers/` | GET | `page_size`, `ordering` | `SourcingOffer[]` | دانشجوی تأییدشده/مرتبط | `ACTIVE / ACCEPTED / EXPIRED / CANCELLED` | `sourcingApi.offers`، `/sourcing` | ✅ متصل |
| پذیرش پیشنهاد | `/api/v1/sourcing-offers/{id}/accept/` | POST | — | `order_id`, `order_status`, `quote_expires_at`, `total_amount_rial` | دانشجوی تأییدشده صاحب درخواست | فقط پیشنهاد ACTIVE و quote معتبر | `sourcingApi.acceptOffer`، `/sourcing` | ✅ متصل |
| اعلان‌ها | `/api/v1/notifications/` | GET | `is_read`, `page_size` | `Notification[]` | کاربر واردشده | PageNumberPagination | `notificationsApi.list` | ✅ متصل |
| تعداد خوانده‌نشده | `/api/v1/notifications/unread-count/` | GET | — | `unread_count` | کاربر واردشده | — | `notificationsApi.unreadCount` | ✅ متصل |
| خواندن یک اعلان | `/api/v1/notifications/{id}/read/` | POST | — | `Notification` | صاحب اعلان | — | `notificationsApi.markRead` | ✅ متصل |
| خواندن همه | `/api/v1/notifications/read-all/` | POST | — | `marked_read` | کاربر واردشده | — | `notificationsApi.markAllRead` | ✅ متصل |
| تسویه فروشنده | `/api/v1/seller/payouts/` | GET | `page_size`, `ordering` | `SellerPayout[]` | فروشنده | PageNumberPagination | `sellerApi.payouts`، `/seller/payouts` | ✅ متصل |
| حساب بانکی | `/api/v1/seller/bank-accounts/` | GET/POST | `iban`, `account_holder_name`, `bank_name` | `BankAccount` یا `{results: []}` | فروشنده | وضعیت تأیید حساب از backend | `sellerApi.bankAccounts/createBankAccount` | ✅ متصل |

## Admin / Staff

| UI capability | Exact URL | Method | Request fields | Response fields | Auth / permission | Pagination / status | Evidence | Status |
|---|---|---|---|---|---|---|---|---|
| داشبورد | `/api/v1/admin/analytics/` | GET | — | شمارنده‌های واقعی admin | staff/admin | — | `adminApi.analytics`، `/admin` | ✅ متصل |
| تأییدهای دانشجویی | `/api/v1/admin/student-verifications/` | GET | `status`, `page_size` | `AdminVerification[]` | staff/admin | PageNumberPagination | `adminApi.verifications` | ✅ متصل |
| مدرک خصوصی | `/api/v1/admin/student-verifications/{id}/document/` | GET | — | blob/private media | staff/admin | دسترسی مستقیم به MEDIA ندارد؛ از API-stream | `adminApi.verificationDocument` | ✅ متصل |
| بررسی تأیید | `/api/v1/admin/student-verifications/{id}/review/` | POST | `decision`, `note` | `AdminVerification` | staff/admin | `APPROVE / REJECT` | `adminApi.reviewVerification` | ✅ متصل |
| درخواست‌های لغو | `/api/v1/admin/cancellation-requests/` | GET | `page_size` | `{count, results}` | staff/admin | — | `adminApi.cancellations` | ✅ متصل |
| تصمیم لغو | `/api/v1/admin/cancellation-requests/{id}/decision/` | POST | `decision`, `note` | `AdminCancellation` | staff/admin | `APPROVE / REJECT` | `adminApi.decideCancellation` | ✅ متصل |
| پرداخت‌های admin | `/api/v1/admin/payments/` | GET | `status`, `page_size` | `AdminPayment[]` | staff/admin | PageNumberPagination | `adminApi.payments` | ✅ متصل |
| بازپرداخت‌های admin | `/api/v1/admin/refunds/` | GET | `status`, `page_size` | `Refund[]` | staff/admin | PageNumberPagination | `adminApi.refunds` | ✅ متصل |
| تصمیم بازپرداخت | `/api/v1/admin/refunds/{uuid}/decision/` | POST | `decision`, `note` | `Refund` | staff/admin | فقط `REQUESTED` | `adminApi.decideRefund` | ✅ متصل |
| پردازش بازپرداخت | `/api/v1/admin/refunds/{uuid}/process/` | POST | — | `Refund` | staff/admin | فقط `ADMIN_APPROVED` | `adminApi.processRefund` | ✅ متصل |
| درخواست‌های تأمین admin | `/api/v1/admin/book-requests/` | GET | `status`, `page_size` | `BookRequest[]` | staff/admin | PageNumberPagination | `adminApi.bookRequests` | ✅ متصل |
| پیشنهادهای تأمین admin | `/api/v1/admin/sourcing-offers/` | GET/POST | `book_request`, `supplier`, `book_edition`, `title_snapshot`, `sale_price_rial`, `supply_cost_rial`, `direct_cost_rial`, `quantity_available`, `expires_at`, `notes` | `AdminSourcingOffer` | staff/admin | وضعیت offer | `adminApi.sourcingOffers/createSourcingOffer` | ✅ متصل |
| تأمین‌کنندگان | `/api/v1/admin/suppliers/` | GET/POST | `name`, `contact_name`, `phone`, `email`, `notes`, `is_active` | `Supplier` | staff/admin | PageNumberPagination | `adminApi.suppliers/createSupplier` | ✅ متصل |
| تنظیمات سیستم | `/api/v1/admin/settings/` | GET | — | `AdminSettings` | staff/admin | — | `adminApi.settings` | ✅ متصل |
| به‌روزرسانی تنظیم | `/api/v1/admin/settings/{key}/` | PATCH | `value`, `reason` | `{key, value, updated_at}` | staff/admin | audit ثبت می‌شود | `adminApi.updateSetting` | ✅ متصل |
| Audit log | `/api/v1/admin/audit-logs/` | GET | `page_size`, filters | `AuditLog[]` | staff/admin | PageNumberPagination | `adminApi.auditLogs` | ✅ متصل |
| کاربران | `/api/v1/admin/users/` | GET | `search`, `page_size` | `AdminUser[]` | staff/admin | PageNumberPagination | `adminApi.users` | ✅ متصل |
| وضعیت کاربر | `/api/v1/admin/users/{id}/status/` | POST | `action`, `reason` | `AdminUser` | staff/admin | `SUSPEND / REACTIVATE` | `adminApi.setUserStatus` | ✅ متصل |
| آگهی‌های admin | `/api/v1/admin/listings/` | GET | `status`, `page_size` | `AdminListing[]` | staff/admin | PageNumberPagination | `adminApi.listings` | ✅ متصل |
| moderation آگهی | `/api/v1/admin/listings/{id}/moderate/` | POST | `action`, `note` | `AdminListing` | staff/admin | `REMOVE / RESTORE` | `adminApi.moderateListing` | ✅ متصل |
| گزارش‌های آگهی | `/api/v1/admin/listing-reports/` | GET | `status`, `page_size` | `AdminListingReport[]` | staff/admin | PageNumberPagination | `adminApi.listingReports` | ✅ متصل |
| بررسی گزارش | `/api/v1/admin/listing-reports/{id}/review/` | POST | `action`, `note` | `AdminListingReport` | staff/admin | `REMOVE / DISMISS` | `adminApi.reviewListingReport` | ✅ متصل |
| اختلاف‌های admin | `/api/v1/admin/disputes/` | GET | `status`, `page_size` | `Dispute[]` | staff/admin | PageNumberPagination | `adminApi.disputes` | ✅ متصل |
| حل اختلاف | `/api/v1/admin/disputes/{uuid}/resolve/` | POST | `decision`, `note`, `issue_full_refund` | `Dispute` | staff/admin | `BUYER / SELLER / REJECT / CLOSE` | `adminApi.resolveDispute` | ✅ متصل |

## قابلیت‌های بدون endpoint در بک‌اند محلی

در `config/api_urls.py` هیچ app برای chat/support/wishlist/reviews/profile عمومی/session/password-reset include نشده است. جست‌وجوی `urls*.py` برای `chat|support|ticket|wishlist|review|rating|session|reset` فقط `review`های ادمین (تأیید دانشجو و گزارش آگهی) را برگرداند — نه قابلیت‌های عمومی.

| UI capability | وضعیت | شواهد جست‌وجو | رفتار V2 |
|---|---|---|---|
| چت عمومی | endpoint ندارد | `config/api_urls.py`؛ `grep` روی `apps/**/urls*.py` | صفحه `/community/chat` وضعیت «API ندارد» را صادقانه نشان می‌دهد؛ هیچ پیام mock نمی‌شود |
| چت خصوصی سفارش | endpoint ندارد | همان جست‌وجو + نبود route در `apps/orders/urls.py` | دکمه/مسیر چت خصوصی ساخته نشده؛ در جزئیات سفارش فقط timeline واقعی است |
| تیکت پشتیبانی | endpoint ندارد | همان جست‌وجو؛ هیچ `support` app وجود ندارد | `/support` FAQ واقعی و مسیرهای پیگیری دارد؛ فرم تیکت به‌عنوان «unavailable» علامت‌گذاری شده |
| Wishlist | endpoint ندارد | همان جست‌وجو | `/account/wishlist` صفحه unavailable با توضیح وابستگی backend |
| نظرات/امتیاز | endpoint ندارد | همان جست‌وجو | هیچ امتیاز یا review ساختگی نمایش داده نمی‌شود |
| پروفایل عمومی | endpoint ندارد | همان جست‌وجو | `/u/:username` صفحه unavailable؛ داده خصوصی نمایش داده نمی‌شود |
| مدیریت Sessionها | endpoint ندارد | همان جست‌وجو | صفحه unavailable؛ توکن فقط local storage مرورگر است |
| بازیابی رمز | endpoint ندارد | `apps/accounts/urls_auth.py` فقط token/refresh/logout/change/register/OTP دارد | لینک «فراموشی رمز» به unavailable state می‌رود؛ هیچ reset جعلی وجود ندارد |

## نکات قرارداد

- `Book` در backend فیلد slug ندارد؛ V2 از `/books/:id` عددی استفاده می‌کند.
- backend فیلد cover image برای Book ندارد؛ جلد کاتالوگ در V2 تایپوگرافیک و از metadata واقعی ساخته می‌شود. آگهی‌ها تصاویر واقعی آپلودشده دارند.
- C2C order در API مستقیماً `AWAITING_PAYMENT` ساخته می‌شود؛ action «پذیرش فروشنده» وجود ندارد و V2 آن را نمی‌سازد.
- ساخت book request و accept offer به دانشجوی تأییدشده محدود است؛ offer را admin/supplier می‌سازد، نه خریدار عمومی.
- پرداخت provider در محیط محلی sandbox است و `PAYMENT_PROVIDER_APPROVED=False`؛ هیچ موفقیت پرداخت واقعی ادعا نمی‌شود. verify نیز fail-closed است.
- refund: تصمیم فقط روی `REQUESTED`، پردازش فقط روی `ADMIN_APPROVED`.
- throttle پیش‌فرض: anon `60/min`, user `300/min`, otp `5/min`, auth `10/min`؛ QA نهایی با throttle موقت بالاتر اجرا شد تا 429 ناشی از ترافیک تست حذف شود.

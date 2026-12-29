# وابستگی‌های بک‌اند — وضعیت نهایی Frontend V2

بازبینی: **2026-12-11**  
مرجع: بک‌اند محلی `C:\path\to\project\Compusbook` (Django/DRF)، `config/api_urls.py` و URL moduleهای هر app.  
هیچ model، migration، serializer، permission، منطق مالی/سفارش/رزرو/موجودی یا فایل بک‌اند تغییر نکرده است.

## 1) قابلیت‌های موجود که V2 به آن‌ها وصل است

| قابلیت | routeهای واقعی | وضعیت V2 | شواهد |
|---|---|---|---|
| ورود/OTP/ثبت‌نام/تغییر رمز/خروج | `/auth/token/`, `/auth/request-otp/`, `/auth/verify-otp/`, `/auth/register/`, `/auth/password/change/`, `/auth/logout/` | کامل و متصل | `src/api/endpoints.ts`، `/auth`، `/account` |
| پروفایل و دانشجو | `/users/me/`, `/students/me/`, `/students/verification-status/`, `/students/verification-requests/` | کامل و متصل | `/account`، `/account/verification` |
| کاتالوگ | `/categories/`, `/books/`, `/book-editions/`, `/universities/` | کامل و متصل | `/catalog`، `/search`، `/discover`، `/books/:id` |
| آگهی C2C | `/listings/`، `publish/`، `mark-unavailable/`، `images/`، `report/` | کامل و متصل؛ فقط دانشجوی تأییدشده publish می‌کند | `/seller/listings`، `/listings/:id` |
| سفارش C2C | `/orders/`، `cancel-request/`، `confirm-delivery/`، `payments/` | کامل و متصل؛ order مستقیماً `AWAITING_PAYMENT` | `/account/orders`، `/checkout` |
| پرداخت | `/payments/:id/`، `/payments/:id/verify/` | فقط sandbox و fail-closed؛ موفقیت واقعی ادعا نمی‌شود | `/checkout`، `/admin/payments` |
| بازپرداخت/اختلاف | `/refunds/`، `/orders/:id/refund-requests/`، `/disputes/`، `/orders/:id/disputes/` | کامل و متصل با state machine واقعی | `/account/orders/:id`، `/admin/refunds`، `/admin/disputes` |
| تأمین (SUPPLIED) | `/book-requests/`، `/book-requests/:id/cancel/`، `/sourcing-offers/`، `/sourcing-offers/:id/accept/` | کامل؛ ساخت request و accept offer فقط برای دانشجوی تأییدشده | `/sourcing`، `/account/book-requests` |
| اعلان‌ها | `/notifications/`، `unread-count/`، `:id/read/`، `read-all/` | کامل و متصل | `/account/notifications`، header |
| فروشنده | `/seller/payouts/`، `/seller/bank-accounts/` | کامل و متصل | `/seller/payouts` |
| مدیریت | `/admin/analytics/`، verifications/document/review، cancellations/decision، payments، refunds/decision/process، book-requests، sourcing-offers، suppliers، settings، audit-logs، users/status، listings/moderate، listing-reports/review، disputes/resolve | کامل و متصل؛ هر بخش با guard نقش admin | `/admin/*` |
| نقش‌ها/دسترسی | JWT + permissionهای backend (staff/admin، owner، verified student) | gate سمت فرانت + اتکا به backend | `RequireAuth`، `AdminShell`، QA نقش‌ها |

جزئیات دقیق URL/field/enum در `docs/API_CONTRACT_MATRIX_TEMPLATE.md` ثبت شده است.

## 2) قابلیت‌هایی که بک‌اند محلی endpoint ندارد

این موارد در V2 **mock نشده‌اند**؛ صفحه یا بخش مربوطه با پیام صادقانه «API ندارد / unavailable» نمایش داده می‌شود.

| قابلیت | نتیجه جست‌وجو در بک‌اند | رفتار V2 | مسیر جایگزین پیشنهادی (نیازمند تأیید) |
|---|---|---|---|
| چت عمومی | هیچ app/route در `config/api_urls.py` و `apps/**/urls*.py` وجود ندارد | `/community/chat` → unavailable state | افزودن app chat + moderation + permission؛ خارج از scope فعلی |
| چت خصوصی سفارش | route در `apps/orders/urls.py` نیست | هیچ دکمه یا conversation ساختگی در order detail نیست | app chat خصوصی + owner-only permission + immutable audit؛ نیازمند تأیید |
| تیکت پشتیبانی | app/route `support` وجود ندارد | `/support` FAQ واقعی و مسیرهای پیگیری دارد؛ فرم تیکت unavailable است | app tickets با attachment و status |
| Wishlist | app/route `wishlist` وجود ندارد | `/account/wishlist` → unavailable | app wishlist با relation به book/listing |
| نظرات و امتیاز | route `review/rating` عمومی وجود ندارد | هیچ ستاره/امتیاز ساختگی نمایش داده نمی‌شود | app reviews با moderation و verified-purchase gate |
| پروفایل عمومی | route `/u/:username` یا public profile API وجود ندارد | `/u/:username` → unavailable؛ داده خصوصی نمایش داده نمی‌شود | public profile serializer با فیلدهای محدود |
| مدیریت Sessionها | route session list/revoke وجود ندارد | صفحه unavailable | session model یا token blacklist/device list |
| بازیابی رمز | `apps/accounts/urls_auth.py` فقط register/request-otp/verify-otp/token/refresh/logout/password-change دارد | لینک فراموشی رمز → unavailable | reset token + email/SMS flow |

## 3) محدودیت‌های داده‌ای که طراحی V2 را محدود کرد

- `Book` فیلد slug ندارد → route کتاب عددی `/books/:id`.
- `Book` فیلد cover image ندارد → جلد کاتالوگ تایپوگرافیک از metadata واقعی؛ تصویر واقعی فقط برای listing.
- C2C order در API مستقیماً `AWAITING_PAYMENT` ساخته می‌شود و action پذیرش فروشنده وجود ندارد → seller UI هیچ action جعلی ندارد.
- offer تأمین توسط admin/supplier ساخته می‌شود، نه buyer عمومی؛ V2 سطح admin برای ساخت supplier/offer دارد.
- پرداخت provider در محیط محلی sandbox است؛ `PAYMENT_PROVIDER_APPROVED=False` → هیچ «پرداخت موفق» واقعی در UI ادعا نمی‌شود.

## 4) نکات اجرای QA

- throttle پیش‌فرض بک‌اند: anon `60/min`, user `300/min`, otp `5/min`, auth `10/min`.
- matrix اولیه به‌دلیل بار بالای QA (بارگذاری مکرر 69 state) خطاهای 429 گرفت؛ این خطاها مربوط به throttle تست بودند، نه باگ برنامه.
- QA نهایی با `THROTTLE_ANON=3000/min` و `THROTTLE_USER=1000/min` به‌صورت موقت اجرا شد و نتیجه 0 خطای console/overflow/fatal بود. تنظیمات پیش‌فرض بک‌اند تغییر نکرده است.

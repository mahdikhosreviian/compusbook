# CampusBook Frontend V2

فرانت‌اند دوم CampusBook، مستقل از `fronted` و متصل به API واقعی Django/DRF.

- **V2 dev:** `http://localhost:5174`
- **V2 preview:** `http://localhost:4174`
- **Legacy frontend:** `http://localhost:5173` (بدون تغییر)
- **Backend:** `http://127.0.0.1:8000`

ویژگی‌های جدید این نسخه: ثبت‌نام تلفن‌محور (شماره → OTP → پروفایل)، ورود واقعی ادمین با `09130243779` به `/admin`، دانشگاه `شهید باهنر کرمان` در فرم ثبت‌نام، و باتن کتاب روز/شب (کتاب باز در روز، بسته در شب) مستقل از پالت.

## اجرای مستقل V2

```powershell
cd C:\path\to\project\Compusbook\frontend-v2\CampusBook-Frontend-V2-REVISED
npm install
npm run dev
```

سپس `http://localhost:5174/` را باز کنید. dev server مسیرهای `/api` و `/media` را به `http://127.0.0.1:8000` proxy می‌کند.

### Build و Preview

```powershell
npm run typecheck
npm run build
npm run preview
```

`preview` روی `4174` اجرا می‌شود و همان proxy برای `/api` و `/media` دارد. در صورت تغییر آدرس بک‌اند، `vite.config.ts` را در هر دو بخش `server.proxy` و `preview.proxy` به‌روزرسانی کنید.

### متغیرهای محیطی

فایل نمونه: `.env.example`. به‌طور پیش‌فرض نیازی به تنظیم دستی نیست؛ V2 از مسیرهای نسبی `/api/v1` و proxy استفاده می‌کند. برای back-end روی host دیگر:

```powershell
$env:VITE_API_BASE = "http://127.0.0.1:8000/api/v1"
```

(در صورت استفاده از `VITE_API_BASE`، CORS بک‌اند باید همان origin را مجاز کند؛ روش پیشنهادی همان proxy پیش‌فرض است.)

## ثبت‌نام، ورود و تم

- ثبت‌نام: شماره موبایل → کد یک‌بارمصرف → نام/رمز/دانشگاه/شماره دانشجویی → ساخت حساب و ورود خودکار.
- APIهای ثبت‌نام: `POST /api/v1/auth/register/request-otp/` و `POST /api/v1/auth/register/complete/`.
- ورود ادمین واقعی: شماره `09130243779` با رمز `Preview123!` یا OTP؛ پس از ورود به `/admin` هدایت می‌شود.
- تم: دو پالت **Arctic Ice** و **Midnight Emerald** به‌همراه حالت روز/شب جداگانه. آیکن باتن یک کتاب است: در حالت روز باز و در حالت شب بسته.
- دانشگاه `دانشگاه شهید باهنر کرمان — کرمان` در لیست ثبت‌نام موجود است.
- آپلود تصویر آگهی (`/seller/listings/:id`) و مدرک دانشجویی (`/account/verification`) با API واقعی تست شده‌اند.

## اجرای بک‌اند

```powershell
cd C:\path\to\project\Compusbook
.\.venv\Scripts\Activate.ps1
python manage.py runserver 127.0.0.1:8000
```

اگر از environment preview استفاده می‌کنید:

```powershell
. "C:\path\to\project\AppData\Local\Temp\opencode\preview_env.ps1"
cd C:\path\to\project\Compusbook
.\.venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000 --noreload
```

Health check: `http://127.0.0.1:8000/api/v1/health/` → `{"status":"ok","database":"ok"}`.

## اجرای Legacy Frontend (بدون تغییر)

```powershell
cd C:\path\to\project\Compusbook\fronted
npm install
npm run dev
```

Legacy روی `5173` اجرا می‌شود؛ هیچ فایل، dependency، port یا config آن تغییر نکرده است.

## حساب‌های Preview

رمز همه: `Preview123!`

| نقش | شماره |
|---|---|
| ادمین واقعی (staff) | `09130243779` |
| ادمین نمونه | `09120000001` |
| فروشنده | `09120000002` |
| خریدار | `09120000005` |
| دانشجوی در انتظار تأیید | `09120000006` |

این حساب‌ها فقط روی دیتابیس preview محلی معتبرند. داده‌های واقعی از همان API خوانده می‌شود.

## مسیرهای اصلی

- `/` خانه + هیرو مداری هفت‌شیء
- `/search`، `/catalog`، `/discover`
- `/books/:id`، `/listings/:id`
- `/auth` (ثبت‌نام تلفن‌محور، ورود رمز/OTP، هدایت staff به `/admin`)
- `/cart`، `/checkout`
- `/account` (پروفایل، دانشجو، رمز) و `/account/verification`، `/account/notifications`، `/account/orders`، `/account/orders/:id`
- `/account/wishlist`، `/account/chats`، `/account/reviews`، `/account/sessions` (unavailable صادقانه تا زمانی که API وجود ندارد)
- `/sourcing` و `/account/book-requests` (همان صفحه guard‌شده)
- `/seller`، `/seller/listings`، `/seller/listings/new`، `/seller/listings/:id`، `/seller/orders`، `/seller/payouts`
- `/admin` و تمام زیرصفحه‌های مدیریت
- `/about`، `/support`، `/community/chat` (unavailable صادقانه)، `/u/:username` (unavailable صادقانه)

## وضعیت و محدودیت‌ها

- V2 به API واقعی وصل است؛ هیچ endpoint یا داده‌ای invent نشده است.
- پرداخت در محیط محلی sandbox و fail-closed است؛ هیچ «پرداخت موفق» واقعی ادعا نمی‌شود.
- backend برای chat، support ticket، wishlist، reviews، public profile، sessions و password recovery endpoint ندارد؛ V2 این موارد را unavailable نشان می‌دهد و در `docs/BACKEND_DEPENDENCIES.md` مستند کرده است.
- `Book` در backend فیلد slug و cover image ندارد؛ route کتاب عددی و جلد کاتالوگ تایپوگرافیک است. تصاویر واقعی فقط روی listingها هستند.
- C2C order مستقیماً `AWAITING_PAYMENT` ساخته می‌شود؛ action پذیرش فروشنده در API وجود ندارد و در UI هم ساخته نشده است.
- محدودیت شناخته‌شده build: هشدار حجم chunk (`index-BdgmApC_.js` حدود 765 kB، gzip 205.5 kB)؛ build موفق است و این فقط یک هشدار performance است.
- endpointهای ثبت‌نام تلفن‌محور به بک‌اند اضافه شده‌اند؛ `tests/test_accounts.py` با `29 passed` پاس می‌شود. اجرای کامل مجدد کل مجموعه (~19 دقیقه) انجام نشد.

## شواهد QA

- `docs/qa-report.json` — 67 صفحه/state، 0 خطای console، 0 pageerror، 0 صفحه fatal، 0 overflow
- `docs/qa-matrix.json` — 69 state در عرض‌های 320 تا 1920، 0 overflow، 0 fatal، 0 خطای console، 0 دسترسی غیرمنتظره
- `docs/qa-screenshots/` — اسکرین‌شات‌های desktop/mobile/orbit/interaction
- `docs/qa-screenshots/auth-register-*.png` — wizard ثبت‌نام تلفن‌محور
- `docs/qa-screenshots/admin-password-login.png` و `admin-otp-login.png` — ورود ادمین `09130243779`
- `docs/qa-screenshots/mode-*.png`، `book-icon-*.png`، `footer-book-*.png` — چهار ترکیب پالت/حالت و کتاب باز/بسته
- `docs/qa-screenshots/light-*.png` — خوانایی حالت روز در home/catalog/listing/account/admin/drawer
- `docs/qa-screenshots/upload-listing-image.png` و `upload-student-card.png` — آپلود واقعی تصویر و مدرک
- `docs/API_CONTRACT_MATRIX_TEMPLATE.md` — قرارداد کامل API
- `docs/BACKEND_DEPENDENCIES.md` — وابستگی‌ها و missing endpointها
- `docs/DELIVERY_REPORT.md` — گزارش تحویل نهایی (تکمیل‌شده/ناقص/خطاهای باقی‌مانده)

## ساختار کد

```
src/
  api/          client, endpoints, types
  components/   layout, orbital hero, cards, ui
  context/      auth, cart, theme, i18n, toast
  pages/        Home, Catalog, Auth, Account, CartCheckout,
                Orders, Seller, Sourcing, Admin, AdminSystem, Static
  hooks/        async, reduced-motion, persisted state
  App.tsx       route map + guards
  styles.css    design system + responsive/RTL/reduced-motion
```

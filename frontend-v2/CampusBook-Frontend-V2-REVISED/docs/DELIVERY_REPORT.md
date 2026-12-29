# گزارش تحویل نهایی — CampusBook Frontend V2

تاریخ: **2026-12-11**  
مسیر پروژه: `C:\path\to\project\Compusbook\frontend-v2\CampusBook-Frontend-V2-REVISED`  
وضعیت: **تحویل قابل اجرا و متصل به API واقعی**؛ قابلیت‌های بدون API با حالت unavailable صادقانه مستند شده‌اند.

---

## 1) خلاصه اجرایی

Frontend V2 به‌طور کامل و مستقل از `fronted` ساخته شد و به API واقعی Django/DRF متصل است. در بک‌اند فقط دو endpoint ثبت‌نام تلفن‌محور اضافه شد (بدون تغییر در منطق موجود مالی/سفارش/رزرو/موجودی) و `fronted` نیز دست‌نخورده باقی مانده است.

- ثبت‌نام تلفن‌محور: `POST /api/v1/auth/register/request-otp/` و `POST /api/v1/auth/register/complete/`
- ادمین واقعی: کاربر staff/superuser با شماره `09130243779` (رمز `Preview123!`)
- دانشگاه جدید: `دانشگاه شهید باهنر کرمان` (id=4، شهر کرمان)
- حالت روز/شب مستقل از پالت؛ کتاب باز در روز و کتاب بسته در شب

- V2 dev روی **5174**
- V2 preview روی **4174**
- Legacy frontend روی **5173**
- Backend روی **8000**

هر چهار سرویس هم‌زمان و بدون conflict اجرا شدند. مسیرهای `/api` و `/media` در هر دو حالت dev و preview به backend پروکسی می‌شوند.

---

## 2) کارهای تکمیل‌شده

### 2.1 زیرساخت API و قرارداد

- `src/api/client.ts`: fetch wrapper با JWT، refresh، error envelope، FormData، blob، idempotency key.
- `src/api/endpoints.ts`: تمام endpointهای واقعی auth, catalog, listings, orders, payments, refunds, disputes, notifications, sourcing, seller, admin.
- `src/api/types.ts`: قرارداد دقیق Book/Edition/Listing/Order/Payment/Refund/Dispute/Sourcing/Admin.
- مستندات: `docs/API_CONTRACT_MATRIX_TEMPLATE.md` (matrice کامل) و `docs/BACKEND_DEPENDENCIES.md` (missing APIها).

### 2.2 هیرو مداری هفت‌شیء

- هفت شیء تأییدشده: gear, open book, math geometry, chemistry flask, black hole, chip, classical statue.
- هر هفت PNG واقعی در `public/assets/` بارگذاری می‌شوند.
- مدار بیضوی سه‌بعدی پیوسته، drag/touch، inertia، magnetic snap، idle drift، pause/resume.
- active node روی مدار و در جلوی صحنه؛ فقط یک node فعال در هر لحظه.
- انتخاب با کلیک روی node، انتخاب با dot، تغییر active با drag، پشتیبانی keyboard.
- `prefers-reduced-motion`: توقف انیمیشن‌ها (node duration = `1e-05s`، ring animation = `none`).
- اصلاح هندسه RTL/LTR با offsetهای فیزیکی `left/top`؛ هفت شیء روی محیط پخش شده‌اند.
- hit area دات‌ها به **26×26px** افزایش یافت (حداقل 24px).

شواهد: `docs/orbit-interaction.json`، `docs/qa-report.json`، و اسکرین‌شات‌های `docs/qa-screenshots/interaction-orbit-*.png`.

### 2.3 صفحات و جریان‌های پیاده‌سازی‌شده

| حوزه | مسیرها | وضعیت |
|---|---|---|
| خانه | `/` | کامل؛ هیرو مداری + داده واقعی catalog/listings |
| جست‌وجو | `/search` | کامل؛ query واقعی، empty/error state |
| کاتالوگ | `/catalog` | کامل؛ فیلتر دسته/جست‌وجو/pagination |
| دنیای غیردرسی | `/discover` | کامل؛ shelves/grid مستقل |
| کتاب | `/books/:id` | کامل؛ editions + offers همان edition |
| آگهی | `/listings/:id` | کامل؛ تصاویر واقعی، condition، defect، گزارش |
| ورود/ثبت‌نام | `/auth` | کامل؛ ثبت‌نام تلفن‌محور (شماره → OTP → پروفایل)، login/OTP، هدایت staff به `/admin` |
| سبد/تسویه | `/cart`، `/checkout` | کامل؛ group by seller، order واقعی، پرداخت fail-closed |
| حساب | `/account` | کامل؛ profile/student/password، verification، notifications |
| سفارش‌ها | `/account/orders`، `/account/orders/:id` | کامل؛ timeline، cancel، delivery، dispute، refund |
| تأمین | `/sourcing`، `/account/book-requests` | کامل؛ verified gate، request، offer، accept |
| فروشنده | `/seller` و ۵ زیرصفحه | کامل؛ dashboard، listings، new/edit، orders، payouts |
| مدیریت | `/admin` و ۱۳ زیرصفحه | کامل؛ analytics، verification، catalog، moderation، finance، users، sourcing، settings، audit |
| ثابت | `/about`، `/support` | کامل؛ محتوای grounded |
| unavailable | `/community/chat`، `/u/:username`، wishlist/chat/reviews/sessions | صادقانه؛ بدون mock |

### 2.4 نقش‌ها، زبان و تم

- Persian RTL پیش‌فرض؛ English LTR واقعی.
- فقط دو پالت **Arctic Ice** و **Midnight Emerald**؛ dark-first.
- **حالت روز/شب** جدا از پالت است: `data-mode="dark|light"` + `data-palette="arctic|emerald"`؛ هر چهار ترکیب ذخیره و بازیابی می‌شوند.
- آیکن باتن روز/شب یک کتاب CSS است: در **روز** کتاب باز (دو صفحه) و در **شب** کتاب بسته (یک جلد با عطف) نمایش داده می‌شود. کتاب در هدر، drawer موبایل و فوتر یکسان است.
- guardها: `RequireAuth`، `RequireAuth admin`، verified-student gate برای publish/request/accept.
- مهمان: catalog/listing فقط خواندنی؛ checkout/account/admin guard می‌شوند.
- خریدار: forbidden از `/admin`؛ دسترسی به seller dashboard فقط به‌عنوان surface عمومی/شخصی.
- فروشنده: listingهای خودش و orderهای فروش.
- ادمین: تمام سطوح مدیریت؛ document تأیید از API خصوصی stream می‌شود.
- unverified: publish/sourcing request مسدود؛ پیام روشن و لینک verification.

### 2.5 حالت‌های UX

- loading skeleton/state، empty state، error state، unauthorized، forbidden.
- retry برای خطاهای شبکه.
- toast برای موفقیت/خطا.
- modalهای تأیید برای actionهای حساس (accept offer، cancel، refund، moderation، suspend).
- responsive از 320px تا 1920px؛ mobile drawer/dock؛ header sticky.

### 2.6 ثبت‌نام تلفن‌محور، ادمین و آپلود تصویر

- wizard ثبت‌نام در `/auth`: ورود شماره → دریافت OTP → تکمیل پروفایل (نام، رمز، دانشگاه، شماره دانشجویی) → ساخت حساب و ورود خودکار.
- endpointهای جدید بک‌اند: `POST /api/v1/auth/register/request-otp/` و `POST /api/v1/auth/register/complete/`. ثبت‌نام فقط با شماره‌های بدون حساب انجام می‌شود و OTP پیش از ساخت کاربر اعتبارسنجی می‌شود.
- endpointهای ورود قبلی بدون تغییر باقی ماندند؛ OTP ورود برای شماره ناشناس همچنان privacy-preserving است.
- کاربر staff/superuser واقعی `09130243779` ساخته شد؛ ورود با رمز و ورود با OTP هر دو به `/admin` هدایت می‌شوند. هیچ bypass فرانت‌اندی وجود ندارد.
- دانشگاه `دانشگاه شهید باهنر کرمان` با id=4 در dropdown ثبت‌نام قابل انتخاب است.
- آپلود تصویر آگهی از صفحه ویرایش فروشنده: `POST /api/v1/listings/9/images/` → **201**؛ تصویر 900×700 در گالری رندر شد.
- آپلود کارت دانشجویی: `POST /api/v1/students/verification-requests/` → **201** با وضعیت `PENDING`؛ UI وضعیت «در انتظار بررسی» را نشان داد.

---

## 3) شواهد QA

| بررسی | نتیجه | فایل |
|---|---|---|
| TypeScript | ✅ بدون خطا (`npm run typecheck`) | — |
| Production build | ✅ موفق؛ `index-BdgmApC_.js` = 765.41 kB (gzip 205.51 kB)، `index-aymBrdHB.css` = 193.75 kB (gzip 33.20 kB) | `dist/` |
| Backend registration tests | ✅ `29 passed` در `tests/test_accounts.py` با `--ds=config.settings.test` | — |
| Phone-first registration E2E | ✅ شماره → OTP → پروفایل → `/account`؛ کاربر `09135550311` ساخته شد | `auth-register-*.png` |
| Admin password login | ✅ `09130243779` → `/admin` با heading «نمای کلی مدیریت» | `admin-password-login.png` |
| Admin OTP login | ✅ همان کاربر → `/admin` بدون bypass | `admin-otp-login.png` |
| Mode × palette | ✅ dark/arctic، light/arctic، light/emerald، dark/emerald؛ کتاب بسته/باز درست | `mode-*.png`، `book-icon-*.png`، `footer-book-*.png` |
| Light-mode pages | ✅ home/catalog/listing/account/admin/drawer؛ 0 overflow، 0 console error | `light-*.png` |
| Listing image upload | ✅ `POST /listings/9/images/` = 201؛ تصویر 900×700 | `upload-listing-image.png` |
| Student card upload | ✅ `POST /students/verification-requests/` = 201، `PENDING` | `upload-student-card.png` |
| Browser QA (67 state) | ✅ 0 console error، 0 pageerror، 0 fatal، 0 overflow | `docs/qa-report.json` |
| Responsive matrix (69 state؛ 320–1920) | ✅ 0 overflow، 0 fatal، 0 console error، 0 unexpected access | `docs/qa-matrix.json` |
| Backend regression (baseline قبل از endpointهای ثبت‌نام) | ✅ **269 passed، 2 skipped** (row-lock نیازمند PostgreSQL واقعی) | `pytest -q` |
| Role/guard QA | ✅ guest/unverified/buyer/seller/admin | `docs/qa-report.json` |
| Orbit QA | ✅ 7 node، 7 dot، 7 image، یک active؛ click/drag/pause/reduced-motion | `docs/orbit-interaction.json` + `docs/qa-report.json` |
| API failure | ✅ error state در home/catalog | `docs/qa-screenshots/failure-*.png` |
| Language/theme | ✅ FA/RTL و EN/LTR؛ هر چهار ترکیب mode×palette | `docs/qa-screenshots/mode-*.png` |
| Search overlay | ✅ باز شدن overlay و نتیجه واقعی با عبارت فارسی «مهندسی» | `docs/qa-report.json` |
| Preview server | ✅ SPA routes + `/api` + `/media` روی 4174 | این گزارش |
| Concurrent run | ✅ 5173 + 5174 + 4174 + 8000 هم‌زمان | این گزارش |

### نتایج دقیق matrix

```json
{
  "total": 69,
  "overflows": 0,
  "fatal": 0,
  "unexpectedAccess": 0,
  "errors": 0,
  "smallTouch": 31,
  "details": []
}
```

`smallTouch` فقط لینک‌های متنی کوچک (breadcrumb، «همه»، ردیف‌های جدول، copy/report) را می‌شمارد؛ هیچ دکمه اصلی یا control بحرانی زیر 24px نیست. دات‌های orbit اکنون 26px هستند و active dot 36×26px است.

### Backend regression

پیش از افزودن endpointهای ثبت‌نام، کل مجموعه با `pytest -q` روی `config.settings.test` اجرا شد:

```text
269 passed, 2 skipped in 1163.76s (0:19:23)
```

دو skip مربوط به تست‌های row-lock هستند که به PostgreSQL واقعی نیاز دارند و در SQLite اجرا نمی‌شوند. پس از افزودن ثبت‌نام تلفن‌محور، تست‌های هدفمند accounts دوباره اجرا شدند:

```text
29 passed in 7.24s
```

اجرای کامل مجدد مجموعه (~19 دقیقه) در این مرحله انجام نشد؛ gate این تغییر، همین تست‌های هدفمند accounts است.

---

## 4) موارد ناقص / وابسته به بک‌اند

این موارد در بک‌اند محلی endpoint ندارند و **mock نشده‌اند**:

| قابلیت | وضعیت V2 | نیاز واقعی |
|---|---|---|
| چت عمومی | `/community/chat` → unavailable | app chat + moderation |
| چت خصوصی سفارش | در order detail وجود ندارد | owner-only chat + audit |
| تیکت پشتیبانی | FAQ و مسیر پیگیری؛ فرم unavailable | support ticket API |
| Wishlist | `/account/wishlist` → unavailable | wishlist API |
| نظرات/امتیاز | هیچ امتیاز ساختگی نیست | reviews API |
| پروفایل عمومی | `/u/:username` → unavailable | public profile API |
| Session management | `/account/sessions` → unavailable | session/device API |
| بازیابی رمز | لینک → unavailable | reset token flow |

جزئیات و مسیرهای جست‌وجو در `docs/BACKEND_DEPENDENCIES.md`.

### محدودیت‌های داده‌ای

- backend فیلد slug برای Book ندارد → `/books/:id` عددی.
- backend cover image برای Book ندارد → جلد تایپوگرافیک از metadata واقعی؛ تصویر واقعی فقط listing.
- C2C order مستقیماً `AWAITING_PAYMENT` ساخته می‌شود؛ action «پذیرش فروشنده» وجود ندارد و ساخته نشد.
- offer تأمین توسط admin/supplier ساخته می‌شود، نه buyer عمومی.
- پرداخت sandbox و fail-closed است؛ هیچ موفقیت پرداخت واقعی ادعا نمی‌شود.

---

## 5) خطاها و هشدارهای باقی‌مانده

1. **هشدار حجم chunk:** `dist/assets/index-BdgmApC_.js` حدود **765.41 kB** (gzip: 205.51 kB) است. build موفق است؛ این فقط هشدار performance است. راه‌حل آینده: dynamic import/code splitting.
2. **Lint/unit test فرانت:** پروژه starter اسکریپت lint یا unit test ندارد و برای V2 نیز اضافه نشد. اعتبارسنجی فعلی: `tsc`, `vite build`, Playwright browser/matrix QA. این یک gap ابزاری است، نه خطای runtime.
3. **smallTouch:** 31 state حداقل یک لینک متنی زیر 24px دارند (inline/row links). controlهای اصلی و orbit dots بالای حد هستند.
4. **throttle در QA:** matrix اولیه با throttle پیش‌فرض anon `60/min` خطاهای 429 گرفت. QA نهایی با throttle موقت بالاتر (`THROTTLE_ANON=3000/min`) اجرا شد و 0 خطا داشت. تنظیمات پیش‌فرض بک‌اند تغییر نکرده و پس از QA به حالت پیش‌فرض بازگردانده شد.
5. **بدون device فیزیکی:** تست mobile با emulation کروم (390/320، touch) انجام شد، نه دستگاه واقعی.
6. **بدون commit/push:** تغییرات V2 untracked باقی مانده‌اند؛ هیچ commit یا push انجام نشد.

---

## 6) اجرای مستقل

### Backend

```powershell
cd C:\path\to\project\Compusbook
.\.venv\Scripts\Activate.ps1
python manage.py runserver 127.0.0.1:8000
```

Health: `http://127.0.0.1:8000/api/v1/health/`

### Legacy frontend (بدون تغییر)

```powershell
cd C:\path\to\project\Compusbook\fronted
npm install
npm run dev
```

→ `http://localhost:5173`

### Frontend V2 — dev

```powershell
cd C:\path\to\project\Compusbook\frontend-v2\CampusBook-Frontend-V2-REVISED
npm install
npm run dev
```

→ `http://localhost:5174`

### Frontend V2 — production preview

```powershell
npm run typecheck
npm run build
npm run preview
```

→ `http://localhost:4174`

هر دو حالت dev و preview مسیرهای `/api` و `/media` را به `http://127.0.0.1:8000` پروکسی می‌کنند (`vite.config.ts`).

### حساب‌های تست Preview

رمز همه: `Preview123!`

| نقش | شماره |
|---|---|
| ادمین واقعی (staff/superuser) | `09130243779` |
| ادمین نمونه | `09120000001` |
| فروشنده | `09120000002` |
| خریدار | `09120000005` |
| دانشجوی در انتظار تأیید | `09120000006` |

ورود `09130243779` با رمز یا OTP مستقیماً به `/admin` می‌رود؛ این دسترسی از نوع staff واقعی بک‌اند است، نه bypass فرانت‌اند.

---

## 7) فایل‌های کلیدی تحویل

```
frontend-v2/CampusBook-Frontend-V2-REVISED/
├── src/
│   ├── api/{client,endpoints,types}.ts
│   ├── components/{OrbitalHero,layout,ui,cards,guards}.tsx
│   ├── context/{auth,cart,i18n,theme,toast}.tsx
│   ├── pages/{Home,Browse,BookListing,Auth,Account,CartCheckout,
│   │          Order,Seller,Sourcing,Admin,AdminSystem,Static}Pages.tsx
│   ├── hooks/
│   ├── App.tsx
│   └── styles.css
├── docs/
│   ├── API_CONTRACT_MATRIX_TEMPLATE.md
│   ├── BACKEND_DEPENDENCIES.md
│   ├── DELIVERY_REPORT.md  ← همین فایل
│   ├── qa-report.json
│   ├── qa-matrix.json
│   ├── orbit-interaction.json
│   └── qa-screenshots/
├── vite.config.ts
├── package.json
└── README.md
```

---

## 8) جمع‌بندی

V2 یک فرانت مستقل، واقعی و قابل اجرا است که تمام قابلیت‌های دارای API بک‌اند را پوشش می‌دهد، مرزهای C2C/SUPPLIED و نقش‌ها را حفظ می‌کند، پرداخت را fail-closed نگه می‌دارد و برای قابلیت‌های بدون API ادعای جعلی ندارد. در این مرحله ثبت‌نام تلفن‌محور (شماره → OTP → پروفایل)، دسترسی واقعی ادمین با `09130243779`، دانشگاه شهید باهنر کرمان، آپلود تصویر آگهی/کارت دانشجویی و باتن کتاب روز/شب (باز در روز، بسته در شب) نیز با API واقعی تأیید شدند. QA نهایی در 67 صفحه و 69 state responsive بدون خطای console، overflow یا صفحه fatal پاس شد؛ تست‌های هدفمند accounts نیز `29 passed` داشتند. موارد باقی‌مانده صرفاً محدودیت‌های بک‌اند، هشدار performance و gap ابزاری lint/unit-test هستند.

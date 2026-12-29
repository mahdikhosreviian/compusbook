# فهرست دارایی‌های بصری

همه فایل‌ها در `public/assets/` قرار دارند. تصاویر اصلی باید در UI واقعی استفاده شوند، نه فقط در پوشه باقی بمانند.

## هفت شیء مدار

- `orbit-gear.png` — چرخ‌دنده مکانیکی
- `orbit-book.png` — کتاب باز
- `orbit-math.png` — جسم هندسی/ریاضی
- `orbit-chemistry.png` — بشر شیمی با مایع و قطرات
- `orbit-blackhole.png` — سیاه‌چاله و دیسک برافزایشی
- `orbit-chip.png` — تراشه الکترونیکی
- `orbit-statue.png` — مجسمه کلاسیک؛ دارایی جدید تولیدشده برای رفع کمبود قبلی

## سایر دارایی‌ها

- `astronaut-promo.jpg` — 50,417 bytes
- `category-1.jpg` — 10,364 bytes
- `category-2.jpg` — 10,277 bytes
- `category-3.jpg` — 8,194 bytes
- `category-4.jpg` — 7,934 bytes
- `category-5.jpg` — 7,627 bytes
- `category-6.jpg` — 7,491 bytes
- `cosmic-atmosphere.jpg` — 312,888 bytes
- `cosmic-texture.jpg` — 321,906 bytes
- `orbit-blackhole.png` — 394,552 bytes
- `orbit-book.png` — 338,355 bytes
- `orbit-chemistry.png` — 254,826 bytes
- `orbit-chip.png` — 1,250,587 bytes
- `orbit-gear.png` — 401,532 bytes
- `orbit-general.png` — 363,104 bytes
- `orbit-math.png` — 365,077 bytes
- `orbit-statue.png` — 1,438,879 bytes

## نکات استفاده

- `category-*.jpg` کارت‌های تصویری دسته‌بندی فعلی‌اند؛ در صورت استفاده در فروشگاه واقعی، داده متنی کارت باید از API بیاید.
- `astronaut-promo.jpg` تصویر بنر تبلیغاتی است؛ متن روی آن را در HTML/React جدا و قابل دسترس نگه دار.
- `cosmic-atmosphere.jpg` و `cosmic-texture.jpg` پس‌زمینه/تکسچر هستند؛ برای کاهش حجم و جلوگیری از افت FPS از lazy loading و فشرده‌سازی مناسب استفاده کن.
- `DESIGN-REFERENCE.png` یک تصویر کامل صفحه/ترکیب‌بندی است و نباید به‌عنوان خود رابط raster نمایش داده شود.

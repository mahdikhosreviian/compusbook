# ممیزی نمونه قبلی Frontend V2

این گزارش بر اساس ZIP واقعی `CampusBook-Frontend-V2-COMPLETE-OpenCode.zip` بررسی‌شده در 2026-12-11 است.

## یافته‌های قطعی در کد

1. `src/App.tsx` فقط یک Home component دارد؛ routeهای مستقل محصول در آن پیاده‌سازی نشده‌اند.
2. داده‌های کتاب/قیمت/وضعیت در آرایه ثابت `books` تعریف شده‌اند و به API وصل نیستند.
3. جستجو و فیلتر محلی‌اند و به API واقعی وصل نیستند.
4. سبد خرید صرفاً state محلی و شمارنده است؛ checkout/order/payment ندارد.
5. چت فقط یک پنجره نمایشی با input است؛ ارسال واقعی پیام و public/private separation ندارد.
6. شش subject در starter اولیه تعریف شده بود؛ سند اصلی هفت شیء می‌خواهد. این بسته asset هفتم `orbit-statue.png` را اضافه کرده و starter را به هفت موضوع ارتقا داده است.
7. انتخاب مدار و modal کتاب از یک state مشترک استفاده می‌کردند و امکان تداخل/نمایش جزئیات اشتباه وجود داشت؛ در starter این stateها جدا شده‌اند.
8. starter از React/Framer Motion استفاده می‌کند، اما Three.js/React Three Fiber/GLB scene در آن پیاده نشده است.
9. حلقه‌های CSS می‌چرخند اما اشیا روی مسیر مداری سه‌بعدی واقعی حرکت نمی‌کنند؛ drag/inertia/snap نهایی در starter وجود ندارد.
10. paletteهای CSS فعلی عمدتاً بنفش/آبی‌اند و با دو پالت مصوب Arctic Ice و Midnight Emerald منطبق نیستند.
11. theme toggle فعلی یک light/dark ساده است؛ selector دو palette برند و dark variants واقعی ندارد.
12. کتاب‌های نمونه با gradient ساخته شده‌اند؛ این‌ها فقط mock visuals هستند و نباید جای جلد واقعی کاتالوگ یا عکس واقعی نسخه فیزیکی را بگیرند.
13. بخش non-textbook فقط یک سکشن نمایشی است؛ صفحه مستقل، cinematic transition، horizontal shelves و grid کامل وجود ندارد.
14. مسیرهای `/account` و سایر صفحات واقعی در App پیاده‌سازی نشده‌اند؛ navigation فعلی نباید به‌عنوان route coverage پذیرفته شود.
15. dependency `@vitejs/plugin-react` با `latest` ثبت شده و lockfile در ZIP وجود ندارد؛ OpenCode باید نسخه‌ها را تثبیت و lockfile بسازد.
16. تست build/browser/mobile/E2E در ZIP قبلی اثبات نشده بود.

## وضعیت اصلاح‌شده در این بسته

- asset مستقل مجسمه کلاسیک اضافه شد.
- starter به هفت subject تغییر کرد.
- state انتخاب رشته از انتخاب کتاب جدا شد.
- نسخه پذیرفته‌شده motion demo در `reference/approved-orbital-prototype/` نگه داشته شده است.

این اصلاحات، starter را به فرانت نهایی تبدیل نمی‌کنند؛ پیاده‌سازی کامل طبق سند و دستور OpenCode همچنان لازم است.

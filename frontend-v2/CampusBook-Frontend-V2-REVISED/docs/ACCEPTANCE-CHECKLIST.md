# چک‌لیست پذیرش CampusBook Frontend V2

## P0 — قبل از هر تحویل
- [ ] `fronted` قبلی بدون تغییر باقی مانده است.
- [ ] API Contract Matrix از بک‌اند واقعی تهیه شده است.
- [ ] ۷ گوی/شیء مدار وجود دارند و هویت آن‌ها مطابق مرجع است.
- [ ] مدار بیضوی پیوسته است؛ drag/touch/inertia/magnetic snap کار می‌کند.
- [ ] active node روی محیط و جلوی مدار می‌ماند.
- [ ] هر شیء موشن اختصاصی دارد؛ هدر ثابت است.
- [ ] Dark-first و دو palette دقیق Arctic Ice / Midnight Emerald اعمال شده‌اند.
- [ ] تمام routeهای public/catalog/account/seller/orders/chat/admin پوشش دارند یا blocker مستند دارند.
- [ ] Book/Edition/Listing/InventoryItem در UI قاطی نشده‌اند.
- [ ] تأیید دانشجویی gate انتشار آگهی است.
- [ ] C2C و SUPPLIED مستقل هستند.
- [ ] پرداخت/بازپرداخت/تسویه/تحویل موفقیت optimistic ندارد.
- [ ] چت عمومی دقیقاً یک room است و با private order chat جداست.
- [ ] private chat فقط Owner با strong auth + reason + immutable audit؛ server-side enforced.

## P1 — کیفیت محصول
- [ ] جست‌وجو، فیلتر، pagination و empty/error states.
- [ ] Non-textbook world مستقل با cinematic transition + shelves + grid.
- [ ] Book page با edition selector و همه seller offers همان edition.
- [ ] listing detail با عکس واقعی نسخه و defect notes.
- [ ] cart grouped by seller و checkout validated server-side.
- [ ] seller dashboard و multi-step listing flow.
- [ ] notifications/support/admin مطابق API.
- [ ] فارسی/English، RTL/LTR، تاریخ و تومان.

## QA evidence
- [ ] `npm ci` یا معادل package manager اجرا شده.
- [ ] typecheck
- [ ] lint
- [ ] production build
- [ ] unit/component tests
- [ ] browser E2E desktop
- [ ] browser E2E mobile
- [ ] permission/security tests
- [ ] reduced-motion/WebGL fallback
- [ ] screenshots و logs ذخیره شده‌اند.

هر checkbox فقط با شواهد قابل بازتولید تیک بخورد.

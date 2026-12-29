# استاندارد موشن و کیفیت بصری CampusBook

## Design system

- پیش‌فرض: Dark.
- Palette A — Arctic Ice: `#0B2A3D #104E6F #1E7EA0 #4DB6D6 #A9E4F7 #E6F8FF`.
- Palette B — Midnight Emerald: `#071D16 #0E3B2E #174D38 #2E7D5B #5EBE97 #D6F7E8`.
- هر palette باید dark-first surfaces, readable text, borders, focus, hover, selected, disabled و chart/status variants داشته باشد.
- رنگ سوم برند ممنوع؛ بنفش/نارنجی فقط accent محدود داخل تصاویر هنری و مطابق مرجع.
- theme selector بین دو palette برند باشد، نه بین رنگ‌های دلخواه یا purple brand.

## Motion principles

1. هر موشن هدف دارد؛ صرفاً تکان‌دادن تمام اجزا ممنوع.
2. حرکت اصلی از transform/opacity/shader/GPU باشد؛ layout thrash ممنوع.
3. ورود صفحه cinematic اما کوتاه و قابل skip.
4. کارت کتاب: hover tilt کنترل‌شده desktop؛ press/tilt لمس در mobile؛ heart splash فقط feedback بصری و با reduced-motion fallback.
5. قفسه‌ها: drag/swipe واقعی، snap، edge fade و keyboard controls.
6. فرم‌ها: validation inline، focus transitions، loading progress و error recovery.
7. سفارش: timeline transitions بر اساس server state؛ هیچ موفقیت جعلی.
8. چت: floating launcher draggable، spring snap to nearest edge؛ desktop glass window و mobile full-screen.

## Orbital 3D — هفت شیء

- gear: دو/چند چرخ‌دنده با چرخش هماهنگ و نور فلزی.
- open book: حرکت آرام صفحات/لبه‌ها؛ نه چرخش کامل غیرطبیعی.
- math geometry: چرخش 3D و inner wireframe/core.
- chemistry flask: مایع آبی با slosh، سطح موج‌دار، bubbles و droplets.
- black hole: accretion disk spin، photon ring، particles و glow.
- chip: light pulses و electron/data flow.
- classical statue: subtle light sweep/reflection؛ خود مجسمه morph نکند.

مدار باید ellipse continuous 3D با perspective depth باشد. هفت node روی محیط orbit. active node روی بخش front/near side بماند، بزرگ‌تر/روشن‌تر شود، اما به مرکز صفحه منتقل نشود. Drag, inertia, magnetic snap, idle drift, pause/resume, keyboard, haptic optional.

## Performance/accessibility

- `prefers-reduced-motion`: کاهش/توقف ambient animations، اما interaction ضروری باقی بماند.
- visibilitychange و IntersectionObserver برای pause render خارج viewport.
- DPR cap و adaptive quality؛ تعداد particle کمتر در mobile.
- lazy load مدل‌ها و صفحات؛ compressed textures/GLB.
- هدف: stable 60fps desktop و تجربه روان روی mid-range mobile؛ اعداد واقعی با device تست شوند، ادعای بدون اندازه‌گیری ممنوع.
- WebGL unavailable: fallback زیبا با تصاویر مستقل و controls ساده.

# نقشه صفحات و قابلیت‌ها — معیار تحویل

| حوزه | مسیر پیشنهادی | قابلیت‌های الزامی | API gate |
|---|---|---|---|
| خانه | `/` | Hero مداری ۷ گوی، تازه‌ها، پرفروش‌ها، محبوب دانشگاهی، پیشنهادها، ناموجود/درخواست تأمین | فقط داده واقعی catalog/listings |
| جست‌وجو | `/search` | autocomplete، recent، spelling، فیلترها، pagination | catalog/books/editions/listings واقعی |
| کاتالوگ | `/catalog` و دسته‌ها | رشته/دانشگاه/زبان/ناشر/مترجم/قیمت/موجودی | categories/books/editions |
| دنیای غیردرسی | `/discover` | صفحه مستقل، transition سینمایی، قفسه‌های افقی + grid | داده catalog؛ بدون invent |
| جزئیات کتاب | `/books/:slug` | Book، editions، همه seller offers همان edition | books + editions + listings |
| جزئیات آگهی | `/listings/:id` | عکس واقعی نسخه، condition، defect، seller profile data | listing serializer/detail |
| ورود/ثبت‌نام | `/auth` | mobile/OTP طبق provider و API واقعی | auth endpoints |
| حساب | `/account` | پروفایل، privacy، sessions فقط در صورت API | users/me؛ بقیه API gate |
| تأیید دانشجویی | `/account/verification` | upload، pending/approved/rejected/needs-more | student verification |
| علاقه‌مندی | `/account/wishlist` | add/remove/list | اگر API موجود نیست، backend dependency |
| سبد | `/cart` | seller groups، availability، price refresh | backend validation قبل checkout |
| تسویه | `/checkout` | C2C، costs، payment provider فعال | order/payment API؛ no optimistic success |
| سفارش‌ها | `/account/orders` | timeline، cancel request، dispute، handover | orders/refunds/disputes/delivery |
| سفارش جزئی | `/account/orders/:id` | handover confirm, timeline, order chat entry | فقط state transitions واقعی |
| تأمین | `/account/book-requests` | request, quote, expiry, accept/pay, sourcing timeline | book-requests/sourcing-offers |
| فروشنده | `/seller` | listing status, incoming orders, bank/payout | listings/orders/bank/payout |
| ثبت آگهی | `/seller/listings/new` | catalog edition, condition, price, real photos, defects, preview | listing API + student permission |
| مدیریت آگهی | `/seller/listings` | active/pending/sold/rejected, edit/pause | ListingViewSet actions |
| چت عمومی | `/community/chat` یا overlay | فقط یک room، guest read-only، text/image moderation | اگر route نیست، unavailable + dependency |
| چت خصوصی | `/account/chats` | one conversation per order, buyer/seller only | اگر route نیست، unavailable + dependency |
| اعلان‌ها | `/account/notifications` | list, unread, read one/all, filters | notifications API |
| پشتیبانی | `/support` | ticket, code, replies, attachments, history | اگر route نیست، dependency |
| پروفایل عمومی | `/u/:username` | public fields, completed deals, valid ratings | API gate؛ private data excluded |
| مدیریت | `/admin` | users, verification, catalog, listings, orders, public moderation, finance, support, audit | route + role permission per section |

## نقش‌ها و مجوزها

- مهمان: مشاهده کاتالوگ و چت عمومی فقط read-only.
- کاربر ثبت‌نام‌شده تأییدنشده: browse/buy مجاز؛ publish/sell ممنوع.
- دانشجوی تأییدشده: قابلیت فروش طبق API.
- خریدار/فروشنده: فقط سفارش‌ها و گفت‌وگوهای مرتبط با خودشان.
- Owner: مشاهده چت خصوصی فقط با strong auth و ثبت reason + immutable audit؛ فقط اگر backend این permission را واقعاً enforce کند.
- Support/Finance/Content/Public-chat moderator: هیچ دسترسی به محتوای private order chat.

هر route باید loading, empty, error, unauthorized, forbidden, offline و success state مناسب داشته باشد.

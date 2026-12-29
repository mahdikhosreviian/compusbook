import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  BadgeCheck,
  BookMarked,
  Handshake,
  Layers3,
  LifeBuoy,
  ShieldCheck,
  Sparkles,
  Truck,
} from "lucide-react";
import { catalogApi, listingsApi } from "../api/endpoints";
import { useI18n } from "../lib/i18n";
import { useAsync, useDocumentTitle } from "../lib/useAsync";
import { formatNumber } from "../lib/format";
import {
  AsyncBlock,
  Badge,
  EmptyState,
  ErrorState,
  LoadingState,
  Reveal,
  SectionHeading,
} from "../components/ui";
import { OrbitalHero } from "../components/OrbitalHero";
import {
  BookCard,
  CategoryCard,
  ListingCard,
  PromoCard,
  Shelf,
} from "../components/cards";

export function HomePage() {
  const { t, lang, locale } = useI18n();
  useDocumentTitle(lang === "fa" ? "بازار کتاب دانشگاه" : "The university book market");

  const copy = {
    fa: {
      freshEyebrow: "از قفسه‌های امروز",
      freshTitle: "تازه رسیده‌ها",
      freshBody: "آخرین آگهی‌های فعالی که دانشجویان ثبت کرده‌اند؛ تصاویر و وضعیت از خود آگهی می‌آید.",
      budgetTitle: "انتخاب اقتصادی",
      budgetBody: "کم‌هزینه‌ترین نسخه‌های فعال، مرتب‌شده بر اساس قیمت واقعی ثبت‌شده.",
      editionsTitle: "کتاب‌های چندنسخه‌ای",
      editionsBody: "این قفسه بر اساس تعداد نسخه‌های ثبت‌شده در کاتالوگ ساخته شده است، نه آمار فروش.",
      categoriesTitle: "قفسه‌های موضوعی",
      categoriesBody: "از دسته‌بندی‌های واقعی کاتالوگ شروع کنید و بعد فیلترها را دقیق‌تر کنید.",
      discoverEyebrow: "جهان غیردرسی",
      discoverTitle: "کتاب‌هایی فراتر از درس",
      discoverBody: "ادبیات، هنر، تاریخ و هر چیزی که برای کنجکاوی می‌خوانید؛ در صفحه‌ای مستقل با حرکت سینمایی.",
      sourcingEyebrow: "وقتی کتاب پیدا نمی‌شود",
      sourcingTitle: "درخواست تأمین ثبت کنید",
      sourcingBody: "اگر نسخهٔ مورد نظر در بازار فعال نیست، درخواست خود را ثبت کنید تا مسیر تأمین بررسی شود.",
      howTitle: "چطور CampusBook کار می‌کند",
      howBody: "سه اصل ساده؛ بدون ادعای فراتر از آنچه API واقعاً انجام می‌دهد.",
      step1Title: "کاوش و انتخاب",
      step1Body: "کتاب و نسخه را در کاتالوگ پیدا کنید و آگهی فروشنده را با عکس و وضعیت واقعی ببینید.",
      step2Title: "فروشندهٔ تأییدشده",
      step2Body: "انتشار آگهی فقط برای دانشجوی تأییدشده ممکن است. وضعیت تأیید در هر آگهی مشخص است.",
      step3Title: "تحویل حضوری",
      step3Body: "سفارش‌های C2C با تحویل حضوری پیش می‌روند؛ وضعیت پرداخت فقط از سرور خوانده می‌شود.",
      trust1: "پرداخت fail-closed",
      trust1Body: "هیچ پرداخت موفقی در UI ساخته نمی‌شود؛ تأیید فقط با پاسخ سرور.",
      trust2: "دادهٔ واقعی کاتالوگ",
      trust2Body: "جلدها تایپوگرافیک‌اند چون API فیلد تصویر جلد ندارد؛ عکس آگهی‌ها آپلود واقعی‌اند.",
      trust3: "مسیرهای پیگیری",
      trust3Body: "اختلاف، درخواست لغو و اعلان‌ها از endpointهای موجود استفاده می‌کنند.",
      contactTitle: "پشتیبانی و شفافیت",
      contactBody: "سیستم تیکت در API نیست؛ اما مسیرهای واقعی پیگیری سفارش فعال‌اند. فهرست محدودیت‌ها را ببینید.",
      contactCta: "وضعیت قابلیت‌ها",
      freshCta: "همهٔ آگهی‌ها",
      budgetCta: "همهٔ قیمت‌ها",
      editionsCta: "همهٔ کتاب‌ها",
      categoriesCta: "کاتالوگ کامل",
      viewBook: "مشاهده",
      noFresh: "هنوز آگهی فعالی ثبت نشده است",
      noBudget: "آگهی فعالی برای مقایسهٔ قیمت وجود ندارد",
      noEditions: "کتابی با چند نسخه ثبت نشده است",
      noCategories: "دسته‌بندی فعالی ثبت نشده است",
    },
    en: {
      freshEyebrow: "From today's shelves",
      freshTitle: "Just arrived",
      freshBody: "The latest active listings published by students; photos and condition come from the listing itself.",
      budgetTitle: "Budget picks",
      budgetBody: "The lowest-priced active copies, ordered by the real price stored in the API.",
      editionsTitle: "Books with several editions",
      editionsBody: "This shelf is ordered by the number of editions in the catalog — not by sales.",
      categoriesTitle: "Subject shelves",
      categoriesBody: "Start with live catalog categories, then narrow things down with filters.",
      discoverEyebrow: "Beyond coursework",
      discoverTitle: "Books beyond the syllabus",
      discoverBody: "Literature, art, history and everything you read out of curiosity — in an independent, cinematic space.",
      sourcingEyebrow: "When the book is missing",
      sourcingTitle: "Request a sourced copy",
      sourcingBody: "If the edition you need is not on the market, file a request so the sourcing path can be reviewed.",
      howTitle: "How CampusBook works",
      howBody: "Three simple principles, with no claims beyond what the API actually does.",
      step1Title: "Explore and choose",
      step1Body: "Find a book and edition in the catalog, then inspect the seller's listing, photo and real condition.",
      step2Title: "Verified student sellers",
      step2Body: "Only verified students can publish. Verification state is visible on every listing.",
      step3Title: "In-person handover",
      step3Body: "C2C orders follow an in-person handover; payment status is read from the server only.",
      trust1: "Fail-closed payments",
      trust1Body: "The UI never invents a successful payment; confirmation comes from the server.",
      trust2: "Real catalog data",
      trust2Body: "Covers are typographic because the API has no cover image field; listing photos are real uploads.",
      trust3: "Real follow-up paths",
      trust3Body: "Disputes, cancellation requests and notifications use existing endpoints.",
      contactTitle: "Support and transparency",
      contactBody: "Ticketing is not in the API, but real order follow-up paths are live. Review the documented gaps.",
      contactCta: "Capability status",
      freshCta: "All listings",
      budgetCta: "All prices",
      editionsCta: "All books",
      categoriesCta: "Full catalog",
      viewBook: "View",
      noFresh: "No active listings have been published yet",
      noBudget: "No active listings to compare by price",
      noEditions: "No book has multiple editions yet",
      noCategories: "No active categories yet",
    },
  }[lang];

  const stats = useAsync(
    async () => {
      const [books, editions, listings] = await Promise.all([
        catalogApi.books({ page_size: 1 }),
        catalogApi.editions({ page_size: 1 }),
        listingsApi.list({ page_size: 1, status: "ACTIVE" }),
      ]);
      return {
        books: books.count,
        editions: editions.count,
        listings: listings.count,
      };
    },
    [],
  );

  const fresh = useAsync(
    () =>
      listingsApi.list({
        status: "ACTIVE",
        ordering: "-published_at",
        page_size: 10,
      }),
    [],
  );

  const budget = useAsync(
    () =>
      listingsApi.list({
        status: "ACTIVE",
        ordering: "price_rial",
        page_size: 10,
      }),
    [],
  );

  const books = useAsync(() => catalogApi.books({ page_size: 24, ordering: "title" }), []);
  const categories = useAsync(
    () => catalogApi.categories({ page_size: 8, ordering: "sort_order" }),
    [],
  );

  const categoryNames = new Map(
    (categories.data?.results ?? []).map((category) => [category.id, category.name]),
  );

  const multiEditionBooks = [...(books.data?.results ?? [])]
    .filter((book) => book.editions.length > 1)
    .sort((a, b) => b.editions.length - a.editions.length)
    .slice(0, 10);

  return (
    <div className="route-view home-page">
      <OrbitalHero
        booksCount={stats.data?.books ?? null}
        editionsCount={stats.data?.editions ?? null}
        listingsCount={stats.data?.listings ?? null}
      />

      <section className="home-section container">
        <Reveal>
          <SectionHeading
            eyebrow={copy.freshEyebrow}
            title={copy.freshTitle}
            description={copy.freshBody}
            action={
              <Link to="/search?tab=listings" className="btn btn-ghost btn-sm">
                {copy.freshCta} <ArrowUpRight size={15} />
              </Link>
            }
          />
        </Reveal>
        {fresh.loading ? (
          <LoadingState rows={2} />
        ) : fresh.error ? (
          <ErrorState error={fresh.error} onRetry={fresh.reload} compact />
        ) : (fresh.data?.results.length ?? 0) === 0 ? (
          <EmptyState title={copy.noFresh} body={t("state.emptyBody")} compact />
        ) : (
          <Shelf itemClass="shelf-listings">
            {fresh.data!.results.map((listing) => (
              <ListingCard key={listing.id} listing={listing} />
            ))}
          </Shelf>
        )}
      </section>

      <section className="home-section container">
        <Reveal>
          <SectionHeading
            eyebrow={t("shelf.categories")}
            title={copy.categoriesTitle}
            description={copy.categoriesBody}
            action={
              <Link to="/catalog" className="btn btn-ghost btn-sm">
                {copy.categoriesCta} <ArrowUpRight size={15} />
              </Link>
            }
          />
        </Reveal>
        <AsyncBlock
          state={categories}
          emptyWhen={(data) => data.results.length === 0}
          empty={<EmptyState title={copy.noCategories} compact />}
        >
          {(data) => (
            <div className="category-grid">
              {data.results.map((category) => (
                <CategoryCard key={category.id} category={category} />
              ))}
            </div>
          )}
        </AsyncBlock>
      </section>

      <section className="home-section home-split container">
        <div className="home-split-main">
          <Reveal>
            <SectionHeading
              eyebrow={t("common.price")}
              title={copy.budgetTitle}
              description={copy.budgetBody}
              action={
                <Link to="/search?tab=listings&sort=price_asc" className="btn btn-ghost btn-sm">
                  {copy.budgetCta} <ArrowUpRight size={15} />
                </Link>
              }
            />
          </Reveal>
          {budget.loading ? (
            <LoadingState rows={2} compact />
          ) : budget.error ? (
            <ErrorState error={budget.error} onRetry={budget.reload} compact />
          ) : (budget.data?.results.length ?? 0) === 0 ? (
            <EmptyState title={copy.noBudget} compact />
          ) : (
            <div className="mini-listing-grid">
              {budget.data!.results.slice(0, 4).map((listing) => (
                <ListingCard key={listing.id} listing={listing} />
              ))}
            </div>
          )}
        </div>
        <aside className="home-split-aside">
          <Reveal delay={80}>
            <div className="manifesto-card">
              <span className="eyebrow">
                <ShieldCheck size={14} /> {copy.howTitle}
              </span>
              <p>{copy.howBody}</p>
              <ol className="manifesto-steps">
                <li>
                  <span>01</span>
                  <div>
                    <strong>{copy.step1Title}</strong>
                    <p>{copy.step1Body}</p>
                  </div>
                </li>
                <li>
                  <span>02</span>
                  <div>
                    <strong>{copy.step2Title}</strong>
                    <p>{copy.step2Body}</p>
                  </div>
                </li>
                <li>
                  <span>03</span>
                  <div>
                    <strong>{copy.step3Title}</strong>
                    <p>{copy.step3Body}</p>
                  </div>
                </li>
              </ol>
            </div>
          </Reveal>
        </aside>
      </section>

      <section className="home-section container">
        <Reveal>
          <SectionHeading
            eyebrow={t("shelf.multi")}
            title={copy.editionsTitle}
            description={copy.editionsBody}
            action={
              <Link to="/catalog" className="btn btn-ghost btn-sm">
                {copy.editionsCta} <ArrowUpRight size={15} />
              </Link>
            }
          />
        </Reveal>
        {books.loading ? (
          <LoadingState rows={2} />
        ) : books.error ? (
          <ErrorState error={books.error} onRetry={books.reload} compact />
        ) : multiEditionBooks.length === 0 ? (
          <EmptyState title={copy.noEditions} compact />
        ) : (
          <Shelf itemClass="shelf-books">
            {multiEditionBooks.map((book) => (
              <BookCard
                key={book.id}
                book={book}
                categoryName={
                  book.category_name ??
                  (book.category ? categoryNames.get(book.category) : undefined)
                }
              />
            ))}
          </Shelf>
        )}
      </section>

      <section className="home-section container">
        <div className="promo-grid">
          <Reveal>
            <PromoCard
              eyebrow={copy.discoverEyebrow}
              title={copy.discoverTitle}
              body={copy.discoverBody}
              cta={t("nav.discover")}
              to="/discover"
              image="/assets/astronaut-promo.jpg"
              tone="blue"
            />
          </Reveal>
          <Reveal delay={100}>
            <PromoCard
              eyebrow={copy.sourcingEyebrow}
              title={copy.sourcingTitle}
              body={copy.sourcingBody}
              cta={t("nav.sourcing")}
              to="/account/book-requests"
              image="/assets/cosmic-atmosphere.jpg"
              tone="green"
            />
          </Reveal>
        </div>
      </section>

      <section className="home-section container">
        <Reveal>
          <div className="trust-grid">
            <div className="trust-card">
              <span className="trust-icon"><ShieldCheck size={20} /></span>
              <h3>{copy.trust1}</h3>
              <p>{copy.trust1Body}</p>
            </div>
            <div className="trust-card">
              <span className="trust-icon"><Layers3 size={20} /></span>
              <h3>{copy.trust2}</h3>
              <p>{copy.trust2Body}</p>
            </div>
            <div className="trust-card">
              <span className="trust-icon"><Handshake size={20} /></span>
              <h3>{copy.trust3}</h3>
              <p>{copy.trust3Body}</p>
            </div>
            <div className="trust-card trust-card-cta">
              <span className="trust-icon"><LifeBuoy size={20} /></span>
              <h3>{copy.contactTitle}</h3>
              <p>{copy.contactBody}</p>
              <Link to="/support" className="text-link">
                {copy.contactCta} <ArrowUpRight size={14} />
              </Link>
            </div>
          </div>
        </Reveal>
      </section>

      <section className="home-section container">
        <div className="shelf-footnote">
          <Badge tone="accent">
            <Sparkles size={12} /> {formatNumber(stats.data?.listings ?? 0, locale)}{" "}
            {lang === "fa" ? "آگهی فعال" : "active listings"}
          </Badge>
          <span>{t("footer.rights")}</span>
          <span className="shelf-footnote-links">
            <BadgeCheck size={14} /> {t("common.verifiedSeller")}
            <Truck size={14} /> {lang === "fa" ? "تحویل حضوری" : "In-person handover"}
            <BookMarked size={14} /> {lang === "fa" ? "کاتالوگ واقعی" : "Live catalog"}
          </span>
        </div>
      </section>
    </div>
  );
}

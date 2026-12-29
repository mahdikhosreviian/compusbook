import { Link } from "react-router-dom";
import Hero from "../hero/Hero";
import { useI18n } from "../i18n/I18nContext";
import { useCatalogIndex } from "../hooks/useCatalogIndex";
import { usePageMeta } from "../hooks/useUtilities";
import { BookCard, ListingCard } from "../components/catalog/Cards";
import { BookCover } from "../components/catalog/BookCover";
import { PriceDisplay } from "../components/ui/Badge";
import {
  EmptyState,
  InlineNotice,
  SectionHeading,
  ShelfSkeleton,
  ErrorState,
} from "../components/ui/States";
import { Button } from "../components/ui/Button";
import { FIELDS } from "../data/fields";
import {
  IconArrowLeft,
  IconBook,
  IconPackage,
  IconSparkles,
} from "../components/Icons";

export default function HomePage() {
  const { t, lang, formatNumber } = useI18n();
  const index = useCatalogIndex();
  usePageMeta(t("common.home"), t("home.discoverText"));

  const newBooks = index.books.slice(0, 10);
  const newListings = index.listings.slice(0, 6);
  const categoriesCount = index.categories.length;

  return (
    <div className="home">
      <div className="home-hero-wrap">
        <Hero />
      </div>

      <section className="home-stats" aria-label={t("home.statsBooks")}>
        <div className="home-stat">
          <strong>{index.loading ? "…" : formatNumber(index.bookCount)}</strong>
          <span>{t("home.statsBooks")}</span>
        </div>
        <div className="home-stat">
          <strong>{index.loading ? "…" : formatNumber(index.listingCount)}</strong>
          <span>{t("home.statsListings")}</span>
        </div>
        <div className="home-stat">
          <strong>{index.loading ? "…" : formatNumber(categoriesCount)}</strong>
          <span>{t("common.categories")}</span>
        </div>
        <div className="home-stat home-stat--notice">
          <strong>{t("home.statsUnavailable")}</strong>
          <span>{t("home.popularityUnavailableHint")}</span>
        </div>
      </section>

      <div className="container">
        {index.error ? (
          <div className="home-section">
            <ErrorState error={index.error} onRetry={index.reload} />
          </div>
        ) : null}

        {!index.loading && !index.error && index.books.length === 0 ? (
          <div className="home-section">
            <EmptyState
              title={t("home.emptyCatalog")}
              text={t("search.backendFiltersNote")}
              icon={<IconBook size={28} />}
              action={
                <Button variant="secondary" onClick={index.reload}>
                  {t("common.retry")}
                </Button>
              }
            />
          </div>
        ) : null}

        <section className="home-section" aria-labelledby="home-categories">
          <SectionHeading
            id="home-categories"
            title={t("home.academic")}
            hint={t("home.academicHint")}
            action={
              <Link className="link-arrow" to="/search">
                {t("common.viewAll")} <IconArrowLeft size={14} />
              </Link>
            }
          />
          {index.loading ? (
            <div className="home-fields">
              {Array.from({ length: 7 }, (_, i) => (
                <div className="field-card" key={i}>
                  <span className="field-card__icon skeleton" />
                  <span className="grow">
                    <span className="skeleton" style={{ display: "block", height: 14, width: "70%" }} />
                    <span
                      className="skeleton"
                      style={{ display: "block", height: 10, width: "45%", marginTop: 6 }}
                    />
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="home-fields">
              {FIELDS.map((field) => {
                const entry = index.fieldCategories.find((item) => item.fieldId === field.id);
                const category = entry?.category ?? null;
                const count = category
                  ? index.books.filter((book) => book.category === category.id).length
                  : 0;
                return (
                  <Link
                    key={field.id}
                    className="field-card"
                    to={category ? `/search?category=${category.id}` : `/search?field=${field.id}`}
                  >
                    <span className="field-card__icon" aria-hidden="true">
                      <IconBook size={20} />
                    </span>
                    <span className="field-card__body">
                      <span className="field-card__title">
                        {lang === "fa" ? field.title : field.en}
                      </span>
                      <span className="field-card__meta">
                        {category
                          ? t("availability.copies", { count: formatNumber(count) })
                          : t("home.heroFieldMissing")}
                      </span>
                    </span>
                    <IconArrowLeft size={15} className="field-card__arrow" />
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section className="home-section" aria-labelledby="home-new-books">
          <SectionHeading
            id="home-new-books"
            title={t("home.newBooks")}
            hint={t("home.newBooksHint")}
            action={
              <Link className="link-arrow" to="/search?sort=-created_at">
                {t("common.viewAll")} <IconArrowLeft size={14} />
              </Link>
            }
          />
          {index.loading ? (
            <ShelfSkeleton count={5} />
          ) : newBooks.length > 0 ? (
            <div className="shelf__track">
              {newBooks.map((book) => (
                <BookCard
                  key={book.id}
                  book={book}
                  categoryName={book.category_name ?? index.categoryById.get(book.category ?? -1)?.name}
                  listingCount={index.activeCountByBook.get(book.id) ?? 0}
                  minPrice={index.minPriceByBook.get(book.id)}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              title={t("home.emptyListings")}
              text={t("home.newBooksHint")}
              action={
                <Button size="sm" variant="secondary" onClick={index.reload}>
                  {t("common.retry")}
                </Button>
              }
            />
          )}
        </section>

        <section className="home-section" aria-labelledby="home-new-listings">
          <SectionHeading
            id="home-new-listings"
            title={t("home.newListings")}
            hint={t("home.newListingsHint")}
            action={
              <Link className="link-arrow" to="/search?tab=listings">
                {t("common.viewAll")} <IconArrowLeft size={14} />
              </Link>
            }
          />
          {index.loading ? (
            <div className="listing-grid">
              {Array.from({ length: 3 }, (_, i) => (
                <div className="listing-card" key={i}>
                  <div className="listing-card__media skeleton" />
                  <div className="listing-card__body">
                    <span className="skeleton" style={{ height: 16, width: "76%" }} />
                    <span className="skeleton" style={{ height: 12, width: "46%" }} />
                    <span className="skeleton" style={{ height: 16, width: "36%" }} />
                  </div>
                </div>
              ))}
            </div>
          ) : newListings.length > 0 ? (
            <div className="listing-grid">
              {newListings.map((listing) => (
                <ListingCard key={listing.id} listing={listing} />
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              title={t("home.emptyListings")}
              text={t("seller.noListingsHint")}
              action={
                <Link className="btn btn--secondary btn--sm" to="/sell">
                  {t("common.sell")}
                </Link>
              }
            />
          )}
        </section>

        <section className="home-section">
          <div className="home-missing">
            <InlineNotice tone="warning" title={t("home.bestsellers")}>
              {t("home.popularityUnavailableHint")}
            </InlineNotice>
            <InlineNotice tone="warning" title={t("home.popularAcademic")}>
              {t("home.popularityUnavailableHint")}
            </InlineNotice>
            <InlineNotice tone="warning" title={t("home.personalized")}>
              {t("home.personalizationUnavailableHint")}
            </InlineNotice>
          </div>
        </section>

        <section className="home-section" aria-labelledby="home-unavailable">
          <SectionHeading
            id="home-unavailable"
            title={t("home.unavailable")}
            hint={t("home.unavailableHint")}
            action={
              <Link className="link-arrow" to="/requests">
                {t("book.requestSourcing")} <IconArrowLeft size={14} />
              </Link>
            }
          />
          {index.loading ? (
            <div className="home-unavailable">
              {Array.from({ length: 5 }, (_, i) => (
                <div className="unavailable-card" key={i}>
                  <span className="skeleton" style={{ width: 46, height: 64 }} />
                  <span className="grow">
                    <span className="skeleton" style={{ height: 12, width: "80%" }} />
                    <span className="skeleton" style={{ height: 10, width: "50%", marginTop: 6 }} />
                  </span>
                </div>
              ))}
            </div>
          ) : index.unavailableBooks.length > 0 ? (
            <div className="home-unavailable">
              {index.unavailableBooks.map((book) => (
                <Link key={book.id} className="unavailable-card" to={`/books/${book.id}`}>
                  <BookCover title={book.title} author={book.author} />
                  <span className="unavailable-card__body">
                    <span className="unavailable-card__title">{book.title}</span>
                    <span className="unavailable-card__meta">
                      {t("availability.unavailable")} · {t("book.notifyUnavailable")}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              title={t("home.unavailableEmpty")}
              text={t("home.unavailableHint")}
              icon={<IconPackage size={26} />}
            />
          )}
        </section>

        <section className="home-section">
          <div className="discover-cta">
            <div className="discover-cta__copy">
              <span className="discover-cta__eyebrow">
                <IconSparkles size={14} /> {t("common.discover")}
              </span>
              <h2>{t("home.discoverTitle")}</h2>
              <p>{t("home.discoverText")}</p>
              <Link className="btn btn--emerald" to="/discover">
                {t("discover.enter")} <IconArrowLeft size={16} />
              </Link>
            </div>
            <div className="discover-cta__art" aria-hidden="true">
              <BookCover title="ادبیات" author="CampusBook" />
              <BookCover title="علوم" author="CampusBook" />
            </div>
          </div>
        </section>

        {newBooks[0] ? (
          <p className="text-center small muted" style={{ marginTop: -20, marginBottom: 40 }}>
            {t("home.scrollHint")} ·{" "}
            <PriceDisplay rial={index.minPriceByBook.get(newBooks[0].id) ?? 0} from size="sm" />
          </p>
        ) : null}
      </div>
    </div>
  );
}

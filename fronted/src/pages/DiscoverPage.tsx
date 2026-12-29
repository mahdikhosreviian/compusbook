import { Link } from "react-router-dom";
import { useI18n } from "../i18n/I18nContext";
import { useCatalogIndex } from "../hooks/useCatalogIndex";
import { usePageMeta } from "../hooks/useUtilities";
import { BookCover } from "../components/catalog/BookCover";
import { Badge, PriceDisplay } from "../components/ui/Badge";
import { ErrorState, InlineNotice } from "../components/ui/States";
import {
  IconArrowLeft,
  IconBook,
  IconChevronLeft,
  IconGrid,
  IconSparkles,
} from "../components/Icons";

export default function DiscoverPage() {
  const { t, formatNumber } = useI18n();
  const index = useCatalogIndex();
  usePageMeta(t("discover.title"), t("discover.subtitle"));

  const heroBooks = index.books.slice(0, 3);
  const featured = index.books.slice(0, 12);
  const categories = index.categories.slice(0, 12);

  return (
    <div className="discover-page">
      <div className="container">
        <Link className="discover-back" to="/">
          <IconArrowLeft size={15} />
          {t("discover.return")}
        </Link>

        <section className="discover-hero">
          <div>
            <span className="discover-hero__eyebrow">
              <IconSparkles size={15} />
              Midnight Emerald
            </span>
            <h1>
              {t("discover.title")}
            </h1>
            <p>{t("discover.subtitle")}</p>
            <div className="discover-hero__actions">
              <Link className="btn btn--emerald btn--lg" to="/search?tab=books">
                <IconBook size={17} />
                {t("discover.enter")}
              </Link>
              <Link className="btn btn--emerald-ghost btn--lg" to="/">
                {t("discover.return")}
              </Link>
            </div>
            <p className="small" style={{ opacity: 0.55, marginTop: 18 }}>
              {index.loading
                ? t("common.loading")
                : t("discover.count", {
                    count: formatNumber(index.bookCount),
                  })}
            </p>
          </div>

          <div className="discover-art" aria-hidden="true">
            {heroBooks.map((book) => (
              <BookCover key={book.id} title={book.title} author={book.author} />
            ))}
          </div>
        </section>

        <InlineNotice
          tone="emerald"
          className="discover-notice"
          title={t("discover.backendTitle")}
        >
          {t("discover.backendText")}
        </InlineNotice>

        {index.error ? (
          <div className="mt-2">
            <ErrorState error={index.error} onRetry={index.reload} />
          </div>
        ) : null}

        <section className="discover-section">
          <div className="discover-section__head">
            <div>
              <h2>{t("discover.featured")}</h2>
              <p>{t("discover.featuredHint")}</p>
            </div>
            <Link className="btn btn--emerald-ghost btn--sm" to="/search?tab=books">
              {t("discover.allBooks")}
              <IconChevronLeft size={14} />
            </Link>
          </div>

          {index.loading ? (
            <p style={{ opacity: 0.55 }}>{t("common.loading")}</p>
          ) : featured.length === 0 ? (
            <InlineNotice tone="emerald" className="discover-notice">
              {t("discover.empty")}
            </InlineNotice>
          ) : (
            <div className="discover-books">
              {featured.map((book) => {
                const count = index.activeCountByBook.get(book.id) ?? 0;
                const minPrice = index.minPriceByBook.get(book.id);
                return (
                  <Link
                    key={book.id}
                    className="discover-book"
                    to={`/books/${book.id}`}
                  >
                    <BookCover title={book.title} author={book.author} />
                    <h3 className="discover-book__title">{book.title}</h3>
                    <p className="discover-book__meta">{book.author}</p>
                    <div className="discover-book__foot">
                      {minPrice !== undefined ? (
                        <PriceDisplay rial={minPrice} from size="sm" />
                      ) : (
                        <span className="discover-book__meta">
                          {t("book.noActiveListings")}
                        </span>
                      )}
                      <Badge tone={count > 0 ? "emerald" : "muted"}>
                        {count > 0
                          ? t("availability.copies", {
                              count: formatNumber(count),
                            })
                          : t("availability.unavailable")}
                      </Badge>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section className="discover-section">
          <div className="discover-section__head">
            <div>
              <h2>{t("discover.categories")}</h2>
              <p>{t("search.backendFiltersNote")}</p>
            </div>
            <Badge tone="emerald">
              <IconGrid size={13} />
              {formatNumber(index.categories.length)}
            </Badge>
          </div>

          {categories.length === 0 ? (
            <InlineNotice tone="emerald" className="discover-notice">
              {t("discover.empty")}
            </InlineNotice>
          ) : (
            <div className="discover-categories">
              {categories.map((category) => {
                const count = index.books.filter(
                  (book) => book.category === category.id,
                ).length;
                return (
                  <Link
                    key={category.id}
                    className="discover-category"
                    to={`/search?category=${category.id}`}
                  >
                    <span>{category.name}</span>
                    <span className="row" style={{ gap: 8 }}>
                      <span className="small" style={{ opacity: 0.55 }}>
                        {t("discover.categoryCount", {
                          count: formatNumber(count),
                        })}
                      </span>
                      <IconChevronLeft size={14} />
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section className="discover-section">
          <div className="discover-section__head">
            <div>
              <h2>{t("discover.allBooks")}</h2>
              <p>{t("discover.featuredHint")}</p>
            </div>
            <Link className="btn btn--emerald-ghost btn--sm" to="/search">
              {t("common.search")}
            </Link>
          </div>
          <div className="discover-books">
            {index.books.slice(12, 24).map((book) => (
              <Link key={book.id} className="discover-book" to={`/books/${book.id}`}>
                <BookCover title={book.title} author={book.author} />
                <h3 className="discover-book__title">{book.title}</h3>
                <p className="discover-book__meta">{book.author}</p>
                <div className="discover-book__foot">
                  {index.minPriceByBook.get(book.id) !== undefined ? (
                    <PriceDisplay
                      rial={index.minPriceByBook.get(book.id) as number}
                      from
                      size="sm"
                    />
                  ) : (
                    <span className="discover-book__meta">
                      {t("book.noActiveListings")}
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
          {index.books.length === 0 ? (
            <InlineNotice tone="emerald" className="discover-notice mt-2">
              {t("discover.empty")}
            </InlineNotice>
          ) : null}
        </section>
      </div>
    </div>
  );
}

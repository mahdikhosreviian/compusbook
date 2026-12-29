import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useI18n } from "../i18n/I18nContext";
import { useCatalogIndex } from "../hooks/useCatalogIndex";
import { useApiResource } from "../hooks/useApiResource";
import { usePageMeta, useDebounced } from "../hooks/useUtilities";
import { catalogApi, listingsApi } from "../api/endpoints";
import type { Book, Listing, ListingCondition } from "../api/types";
import { BookCard, ListingCard, conditionKey } from "../components/catalog/Cards";
import { Button } from "../components/ui/Button";
import { Pagination } from "../components/ui/Pagination";
import {
  EmptyState,
  ErrorState,
  InlineNotice,
  PageLoader,
} from "../components/ui/States";
import { FIELDS } from "../data/fields";
import { IconClose, IconFilter, IconSearch } from "../components/Icons";

const PAGE_SIZE = 12;
const SORTS = ["newest", "cheapest", "title"] as const;
const CONDITIONS: ListingCondition[] = ["NEW", "LIKE_NEW", "GOOD", "FAIR", "POOR"];

type Sort = (typeof SORTS)[number];

export default function SearchPage() {
  const { t, lang, formatNumber } = useI18n();
  const [params, setParams] = useSearchParams();
  const index = useCatalogIndex();
  usePageMeta(t("search.title"), t("search.subtitle"));

  const tab = params.get("tab") === "listings" ? "listings" : "books";
  const q = params.get("q") ?? "";
  const field = params.get("field") ?? "";
  const category = params.get("category") ?? "";
  const language = params.get("language") ?? "";
  const condition = params.get("condition") ?? "";
  const availableOnly = params.get("available") !== "0";
  const sortParam = params.get("sort");
  const sort: Sort = SORTS.includes(sortParam as Sort)
    ? (sortParam as Sort)
    : "newest";
  const minPrice = params.get("min") ?? "";
  const maxPrice = params.get("max") ?? "";

  const [draft, setDraft] = useState(q);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const debouncedQuery = useDebounced(q, 320);

  useEffect(() => {
    setDraft(q);
  }, [q]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, category, field, language, condition, availableOnly, sort, minPrice, maxPrice, tab]);

  const fieldCategory = useMemo(() => {
    if (!field) return "";
    return String(index.fieldCategories.find((entry) => entry.fieldId === field)?.category?.id ?? "");
  }, [field, index.fieldCategories]);

  const categoryId = category || fieldCategory;

  const booksResource = useApiResource<{ count: number; results: Book[] }>(
    () =>
      catalogApi.books({
        search: debouncedQuery || undefined,
        category: categoryId || undefined,
        language: language || undefined,
        ordering: sort === "title" ? "title" : sort === "newest" ? "-created_at" : "created_at",
        page_size: 100,
      }),
    [debouncedQuery, categoryId, language, sort],
    tab === "books",
  );

  const listingBookIds = useMemo(() => {
    if (!categoryId || index.books.length === 0) return null;
    const numeric = Number(categoryId);
    return new Set(
      index.books
        .filter((book) => book.category === numeric)
        .map((book) => book.id),
    );
  }, [categoryId, index.books]);

  const minRial = minPrice ? Math.max(0, Number(minPrice) * 10) : undefined;
  const maxRial = maxPrice ? Math.max(0, Number(maxPrice) * 10) : undefined;

  const listingsResource = useApiResource<{ count: number; results: Listing[] }>(
    () =>
      listingsApi.list({
        search: debouncedQuery || undefined,
        condition: condition || undefined,
        price_rial__gte: minRial,
        price_rial__lte: maxRial,
        status: availableOnly ? "ACTIVE" : undefined,
        ordering: sort === "cheapest" ? "price_rial" : "-created_at",
        page_size: 100,
      }),
    [debouncedQuery, condition, minRial, maxRial, availableOnly, sort],
    tab === "listings",
  );

  const books = useMemo(() => {
    const source = booksResource.data?.results ?? [];
    let filtered = source;
    if (availableOnly) {
      filtered = filtered.filter((book) => (index.activeCountByBook.get(book.id) ?? 0) > 0);
    }
    if (minRial !== undefined || maxRial !== undefined) {
      filtered = filtered.filter((book) => {
        const price = index.minPriceByBook.get(book.id);
        if (price === undefined) return false;
        if (minRial !== undefined && price < minRial) return false;
        if (maxRial !== undefined && price > maxRial) return false;
        return true;
      });
    }
    if (sort === "cheapest") {
      filtered = [...filtered].sort(
        (a, b) =>
          (index.minPriceByBook.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
          (index.minPriceByBook.get(b.id) ?? Number.MAX_SAFE_INTEGER),
      );
    }
    return filtered;
  }, [booksResource.data, availableOnly, index.activeCountByBook, index.minPriceByBook, minRial, maxRial, sort]);

  const listings = useMemo(() => {
    let source = listingsResource.data?.results ?? [];
    if (listingBookIds) {
      source = source.filter((listing) => listingBookIds.has(listing.book_edition.book));
    }
    return source;
  }, [listingsResource.data, listingBookIds]);

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === "tab" && value !== "listings") next.delete("tab");
    if (key === "q") next.delete("page");
    setParams(next, { replace: true });
  };

  const updateMany = (entries: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(entries)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };

  const clearFilters = () => {
    const next = new URLSearchParams();
    if (tab === "listings") next.set("tab", "listings");
    if (q) next.set("q", q);
    setParams(next, { replace: true });
  };

  const activeTabCount = tab === "books" ? books.length : listings.length;
  const totalCount = tab === "books" ? booksResource.data?.count ?? 0 : listingsResource.data?.count ?? 0;
  const loading = tab === "books" ? booksResource.loading : listingsResource.loading;
  const error = tab === "books" ? booksResource.error : listingsResource.error;
  const reload = tab === "books" ? booksResource.reload : listingsResource.reload;
  const pagedBooks = books.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pagedListings = listings.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const activeField = FIELDS.find((entry) => entry.id === field);
  const activeCategory = index.categoryById.get(Number(category));
  const filtersActive = Boolean(category || field || language || condition || !availableOnly || minPrice || maxPrice);

  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__copy">
          <span className="eyebrow">{t("common.search")}</span>
          <h1>{q ? t("search.resultsFor", { query: q }) : t("search.title")}</h1>
          <p>{t("search.subtitle")}</p>
        </div>
        <div className="page-head__actions">
          <div className="orders-tabs" style={{ margin: 0 }}>
            <button
              type="button"
              className={tab === "books" ? "is-active" : undefined}
              onClick={() => update("tab", "books")}
            >
              {t("search.allBooks")}
            </button>
            <button
              type="button"
              className={tab === "listings" ? "is-active" : undefined}
              onClick={() => update("tab", "listings")}
            >
              {t("home.newListings")}
            </button>
          </div>
        </div>
      </div>

      <form
        className="row mb-3"
        onSubmit={(event) => {
          event.preventDefault();
          update("q", draft.trim());
        }}
      >
        <div className="header-search" style={{ display: "flex", maxWidth: 560, flex: 1 }}>
          <IconSearch size={18} />
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t("search.placeholder")}
            aria-label={t("search.placeholder")}
          />
          {draft ? (
            <button
              type="button"
              className="icon-button icon-button--plain"
              style={{ width: 28, height: 28 }}
              onClick={() => {
                setDraft("");
                update("q", "");
              }}
              aria-label={t("common.close")}
            >
              <IconClose size={15} />
            </button>
          ) : null}
        </div>
        <Button type="submit" size="md">
          {t("common.search")}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="md"
          iconStart={<IconFilter size={16} />}
          onClick={() => setFiltersOpen(true)}
          className="filter-open-btn"
        >
          {t("search.filters")}
        </Button>
      </form>

      <div className="search-layout">
        <aside className={`filter-panel${filtersOpen ? " is-open" : ""}`}>
          <div className="filter-panel__head">
            <h2>{t("search.filters")}</h2>
            <div className="row">
              {filtersActive ? (
                <button type="button" className="link-arrow" onClick={clearFilters}>
                  {t("search.clearFilters")}
                </button>
              ) : null}
              <button
                type="button"
                className="icon-button icon-button--plain filter-panel__close"
                onClick={() => setFiltersOpen(false)}
                aria-label={t("common.close")}
                style={{ display: "none" }}
              >
                <IconClose size={18} />
              </button>
            </div>
          </div>

          <div className="filter-group">
            <span className="filter-group__title">{t("search.category")}</span>
            <select
              className="field__input field__select"
              value={category}
              onChange={(event) => {
                updateMany({ category: event.target.value, field: "" });
              }}
              aria-label={t("search.category")}
            >
              <option value="">{t("common.all")}</option>
              {index.categories.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-group">
            <span className="filter-group__title">{t("home.academic")}</span>
            <select
              className="field__input field__select"
              value={field}
              onChange={(event) => {
                updateMany({ field: event.target.value, category: "" });
              }}
              aria-label={t("home.academic")}
            >
              <option value="">{t("common.all")}</option>
              {FIELDS.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {lang === "fa" ? entry.title : entry.en}
                </option>
              ))}
            </select>
          </div>

          {tab === "books" ? (
            <div className="filter-group">
              <span className="filter-group__title">{t("search.language")}</span>
              <select
                className="field__input field__select"
                value={language}
                onChange={(event) => update("language", event.target.value)}
                aria-label={t("search.language")}
              >
                <option value="">{t("common.all")}</option>
                <option value="fa">{t("edition.langFa")}</option>
                <option value="en">{t("edition.langEn")}</option>
              </select>
            </div>
          ) : (
            <div className="filter-group">
              <span className="filter-group__title">{t("listing.condition")}</span>
              <div className="filter-options">
                {CONDITIONS.map((entry) => (
                  <label className="filter-option" key={entry}>
                    <input
                      type="radio"
                      name="condition"
                      checked={condition === entry}
                      onChange={() => update("condition", entry)}
                    />
                    {t(conditionKey(entry))}
                  </label>
                ))}
                <label className="filter-option">
                  <input
                    type="radio"
                    name="condition"
                    checked={!condition}
                    onChange={() => update("condition", "")}
                  />
                  {t("common.all")}
                </label>
              </div>
            </div>
          )}

          <div className="filter-group">
            <span className="filter-group__title">{t("search.priceRange")}</span>
            <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
              <input
                className="field__input"
                type="number"
                min="0"
                value={minPrice}
                onChange={(event) => update("min", event.target.value)}
                placeholder={t("search.minPrice")}
                aria-label={t("search.minPrice")}
                dir="ltr"
              />
              <input
                className="field__input"
                type="number"
                min="0"
                value={maxPrice}
                onChange={(event) => update("max", event.target.value)}
                placeholder={t("search.maxPrice")}
                aria-label={t("search.maxPrice")}
                dir="ltr"
              />
            </div>
            <span className="small muted">{t("common.toman")}</span>
          </div>

          <div className="filter-group">
            <label className="filter-option">
              <input
                type="checkbox"
                checked={availableOnly}
                onChange={(event) => update("available", event.target.checked ? "1" : "0")}
              />
              {t("search.availableOnly")}
            </label>
          </div>
        </aside>

        <section aria-live="polite">
          <div className="search-results-head">
            <div>
              <h1>{q ? t("search.resultsFor", { query: q }) : t("search.resultsTitle")}</h1>
              <p>
                {loading ? t("common.loading") : t("search.resultsCount", { count: formatNumber(activeTabCount) })}
                {activeField ? ` · ${lang === "fa" ? activeField.title : activeField.en}` : ""}
                {activeCategory ? ` · ${activeCategory.name}` : ""}
              </p>
            </div>
            <div className="search-sort">
              <label htmlFor="sort">{t("search.sort")}</label>
              <select id="sort" value={sort} onChange={(event) => update("sort", event.target.value)}>
                <option value="newest">{t("search.sortNewest")}</option>
                <option value="cheapest">{t("search.sortCheapest")}</option>
                <option value="title">{t("search.sortTitle")}</option>
              </select>
            </div>
          </div>

          {field && !fieldCategory ? (
            <InlineNotice tone="warning" className="search-note">
              {t("home.heroFieldMissing")}
            </InlineNotice>
          ) : null}

          {loading ? (
            <PageLoader />
          ) : error ? (
            <ErrorState error={error} onRetry={reload} />
          ) : activeTabCount === 0 ? (
            <EmptyState
              title={t("search.noResults")}
              text={t("search.noResultsHint")}
              action={
                filtersActive ? (
                  <Button size="sm" variant="secondary" onClick={clearFilters}>
                    {t("search.clearFilters")}
                  </Button>
                ) : undefined
              }
            />
          ) : tab === "books" ? (
            <>
              <div className="book-grid">
                {pagedBooks.map((book) => (
                  <BookCard
                    key={book.id}
                    book={book}
                    categoryName={book.category_name ?? index.categoryById.get(book.category ?? -1)?.name}
                    listingCount={index.activeCountByBook.get(book.id) ?? 0}
                    minPrice={index.minPriceByBook.get(book.id)}
                  />
                ))}
              </div>
              <Pagination page={page} count={activeTabCount} pageSize={PAGE_SIZE} onChange={setPage} />
            </>
          ) : (
            <>
              <div className="listing-grid">
                {pagedListings.map((listing) => (
                  <ListingCard key={listing.id} listing={listing} />
                ))}
              </div>
              <Pagination page={page} count={activeTabCount} pageSize={PAGE_SIZE} onChange={setPage} />
            </>
          )}

          {totalCount > (tab === "books" ? books.length : listings.length) ? (
            <p className="small muted text-center mt-2">
              {t("search.resultsCount", { count: formatNumber(totalCount) })}
            </p>
          ) : null}

          <p className="small muted text-center mt-2">{t("search.backendFiltersNote")}</p>

          <div className="mt-3 text-center">
            <Link className="link-arrow" to="/requests">
              {t("book.requestSourcing")}
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

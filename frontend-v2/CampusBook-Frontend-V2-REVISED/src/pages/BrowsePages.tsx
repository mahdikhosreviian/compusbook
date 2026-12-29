import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight,
  BookOpen,
  Compass,
  Filter,
  Library,
  Search,
  SlidersHorizontal,
  Sparkles,
  Telescope,
  X,
} from "lucide-react";
import { catalogApi, listingsApi } from "../api/endpoints";
import type { Category } from "../api/types";
import { useI18n } from "../lib/i18n";
import { useAsync, useDocumentTitle } from "../lib/useAsync";
import { formatNumber } from "../lib/format";
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  PageHeader,
  Reveal,
  SearchBox,
} from "../components/ui";
import { BookCard, ListingCard } from "../components/cards";

type Tab = "books" | "listings";

const PAGE_SIZE = 20;

function useQueryState() {
  const [params, setParams] = useSearchParams();
  const update = (patch: Record<string, string | null>, resetPage = true) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([key, value]) => {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    });
    if (resetPage) next.delete("page");
    setParams(next, { replace: true });
  };
  return { params, update };
}

function categoryOptions(categories: Category[]) {
  return [...categories].sort((a, b) => {
    if (a.parent === b.parent) return a.sort_order - b.sort_order || a.name.localeCompare(b.name);
    return (a.parent ?? 0) - (b.parent ?? 0);
  });
}

const POPULAR = {
  fa: ["ریاضی", "فیزیک", "شیمی", "ادبیات", "تاریخ"],
  en: ["Mathematics", "Physics", "Chemistry", "Literature", "History"],
};

const conditionKeys = ["NEW", "LIKE_NEW", "GOOD", "FAIR", "POOR"] as const;

export function SearchPage() {
  const { t, lang, locale } = useI18n();
  useDocumentTitle(t("search.title"));
  const { params, update } = useQueryState();
  const tab: Tab = params.get("tab") === "listings" ? "listings" : "books";
  const q = params.get("q") ?? "";
  const category = params.get("category") ?? "";
  const language = params.get("language") ?? "";
  const condition = params.get("condition") ?? "";
  const minPrice = params.get("min") ?? "";
  const maxPrice = params.get("max") ?? "";
  const sort = params.get("sort") ?? "";
  const page = Math.max(1, Number(params.get("page") ?? "1") || 1);
  const [term, setTerm] = useState(q);
  const [minDraft, setMinDraft] = useState(minPrice);
  const [maxDraft, setMaxDraft] = useState(maxPrice);
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    setTerm(q);
  }, [q]);
  useEffect(() => {
    setMinDraft(minPrice);
    setMaxDraft(maxPrice);
  }, [minPrice, maxPrice]);

  const copy = {
    fa: {
      eyebrow: "جست‌وجوی زنده",
      title: "جست‌وجو در بازار",
      lede: "هم در کاتالوگ کتاب‌ها و هم در آگهی‌های واقعی دانشجویان جست‌وجو کنید. فیلترها به API واقعی ارسال می‌شوند.",
      placeholder: "عنوان، نویسنده، ناشر یا ISBN…",
      booksTab: "کتاب‌ها",
      listingsTab: "آگهی‌ها",
      filters: "فیلترها",
      category: "دسته‌بندی",
      language: "زبان",
      all: "همه",
      condition: "وضعیت نسخه",
      min: "حداقل قیمت (ریال)",
      max: "حداکثر قیمت (ریال)",
      sort: "ترتیب",
      sortRelevance: "مرتبط‌ترین",
      sortNewest: "جدیدترین",
      sortPriceAsc: "ارزان‌ترین",
      sortPriceDesc: "گران‌ترین",
      sortTitle: "عنوان",
      applyPrice: "اعمال قیمت",
      clear: "حذف فیلترها",
      results: "نتیجه",
      forQuery: "برای",
      categoryOnlyBooks: "دسته‌بندی فقط روی کتاب‌ها اعمال می‌شود.",
      priceOnlyListings: "فیلتر قیمت و وضعیت فقط روی آگهی‌هاست.",
      noResultsTitle: "نتیجه‌ای پیدا نشد",
      noResultsBody: "عبارت کوتاه‌تری امتحان کنید یا فیلترها را بردارید. پیشنهادهای زیر از کاتالوگ واقعی هستند.",
      noListingsTitle: "آگهی فعالی مطابق فیلتر نیست",
      noListingsBody: "قیمت یا وضعیت را تغییر دهید یا همهٔ آگهی‌ها را ببینید.",
      seeAllListings: "همهٔ آگهی‌ها",
      seeAllBooks: "همهٔ کتاب‌ها",
      summary: "نتایج مستقیماً از endpoint کاتالوگ و آگهی خوانده می‌شوند.",
      sortLabel: "ترتیب نمایش",
    },
    en: {
      eyebrow: "Live search",
      title: "Search the market",
      lede: "Search both the book catalog and real student listings. Every filter is sent to the live API.",
      placeholder: "Title, author, publisher or ISBN…",
      booksTab: "Books",
      listingsTab: "Listings",
      filters: "Filters",
      category: "Category",
      language: "Language",
      all: "All",
      condition: "Copy condition",
      min: "Minimum price (IRR)",
      max: "Maximum price (IRR)",
      sort: "Sort",
      sortRelevance: "Most relevant",
      sortNewest: "Newest",
      sortPriceAsc: "Lowest price",
      sortPriceDesc: "Highest price",
      sortTitle: "Title",
      applyPrice: "Apply price",
      clear: "Clear filters",
      results: "results",
      forQuery: "for",
      categoryOnlyBooks: "Category applies to books only.",
      priceOnlyListings: "Price and condition filters apply to listings only.",
      noResultsTitle: "No results found",
      noResultsBody: "Try a shorter phrase or remove filters. Suggestions below come from the live catalog.",
      noListingsTitle: "No active listings match",
      noListingsBody: "Adjust the price or condition, or view all listings.",
      seeAllListings: "All listings",
      seeAllBooks: "All books",
      summary: "Results come directly from the catalog and listing endpoints.",
      sortLabel: "Sort results",
    },
  }[lang];

  const categoriesState = useAsync(() => catalogApi.categories({ page_size: 100 }), []);
  const categories = useMemo(
    () => categoryOptions(categoriesState.data?.results ?? []),
    [categoriesState.data],
  );

  const booksState = useAsync(
    () =>
      catalogApi.books({
        search: q || undefined,
        category: category || undefined,
        language: language || undefined,
        ordering: sort || undefined,
        page,
        page_size: PAGE_SIZE,
      }),
    [q, category, language, sort, page],
  );

  const listingsState = useAsync(
    () =>
      listingsApi.list({
        search: q || undefined,
        status: "ACTIVE",
        condition: condition || undefined,
        price_rial__gte: minPrice || undefined,
        price_rial__lte: maxPrice || undefined,
        ordering: sort || "-published_at",
        page,
        page_size: PAGE_SIZE,
      }),
    [q, condition, minPrice, maxPrice, sort, page],
  );

  const state = tab === "books" ? booksState : listingsState;
  const count = state.data?.count ?? 0;
  const hasFilters = Boolean(category || language || condition || minPrice || maxPrice || q);

  const submitSearch = (value: string) => update({ q: value || null, page: null });
  const switchTab = (next: Tab) => update({ tab: next, page: null, condition: null, sort: null });

  const applyPrice = () => {
    update({
      min: minDraft || null,
      max: maxDraft || null,
      page: null,
    });
  };

  const clearFilters = () => {
    update({
      category: null,
      language: null,
      condition: null,
      min: null,
      max: null,
      sort: null,
      page: null,
    });
    setMinDraft("");
    setMaxDraft("");
  };

  return (
    <div className="route-view container search-page">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.lede}
      >
        <div className="page-header-search">
          <SearchBox
            value={term}
            onChange={setTerm}
            onSubmit={() => submitSearch(term)}
            placeholder={copy.placeholder}
          />
        </div>
      </PageHeader>

      <div className="search-tabbar">
        <div className="search-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "books"}
            className={`search-tab ${tab === "books" ? "active" : ""}`}
            onClick={() => switchTab("books")}
          >
            <Library size={17} />
            {copy.booksTab}
            {booksState.data && <span>{formatNumber(booksState.data.count, locale)}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "listings"}
            className={`search-tab ${tab === "listings" ? "active" : ""}`}
            onClick={() => switchTab("listings")}
          >
            <BookOpen size={17} />
            {copy.listingsTab}
            {listingsState.data && <span>{formatNumber(listingsState.data.count, locale)}</span>}
          </button>
        </div>
        <div className="search-tab-actions">
          <Button
            variant="secondary"
            size="sm"
            icon={<Filter size={15} />}
            onClick={() => setFiltersOpen((value) => !value)}
            className="filter-toggle"
          >
            {copy.filters}
            {hasFilters && <span className="filter-count" />}
          </Button>
          <SelectSort
            value={sort}
            onChange={(value) => update({ sort: value || null, page: null })}
            label={copy.sortLabel}
            options={
              tab === "books"
                ? [
                    { value: "", label: copy.sortRelevance },
                    { value: "-created_at", label: copy.sortNewest },
                    { value: "title", label: copy.sortTitle },
                  ]
                : [
                    { value: "-published_at", label: copy.sortNewest },
                    { value: "price_rial", label: copy.sortPriceAsc },
                    { value: "-price_rial", label: copy.sortPriceDesc },
                  ]
            }
          />
        </div>
      </div>

      <div className="search-layout">
        <aside className={`filter-panel ${filtersOpen ? "open" : ""}`} aria-label={copy.filters}>
          <div className="filter-head">
            <h2>
              <SlidersHorizontal size={17} /> {copy.filters}
            </h2>
            <button type="button" className="icon-btn tiny filter-close" onClick={() => setFiltersOpen(false)} aria-label={t("action.close")}>
              <X size={15} />
            </button>
          </div>

          <label className="filter-field">
            <span>{copy.category}</span>
            <select
              value={category}
              onChange={(event) => update({ category: event.target.value || null, page: null })}
              disabled={tab === "listings"}
            >
              <option value="">{copy.all}</option>
              {categories.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.parent ? "— " : ""}
                  {entry.name}
                </option>
              ))}
            </select>
            {tab === "listings" && <small>{copy.categoryOnlyBooks}</small>}
          </label>

          <label className="filter-field">
            <span>{copy.language}</span>
            <select
              value={language}
              onChange={(event) => update({ language: event.target.value || null, page: null })}
              disabled={tab === "listings"}
            >
              <option value="">{copy.all}</option>
              <option value="fa">{lang === "fa" ? "فارسی" : "Persian"}</option>
              <option value="en">{lang === "fa" ? "انگلیسی" : "English"}</option>
            </select>
            {tab === "listings" && <small>{copy.categoryOnlyBooks}</small>}
          </label>

          <label className="filter-field">
            <span>{copy.condition}</span>
            <select
              value={condition}
              onChange={(event) => update({ condition: event.target.value || null, page: null })}
              disabled={tab === "books"}
            >
              <option value="">{copy.all}</option>
              {conditionKeys.map((key) => (
                <option key={key} value={key}>
                  {t(`condition.${key}`)}
                </option>
              ))}
            </select>
            {tab === "books" && <small>{copy.priceOnlyListings}</small>}
          </label>

          <div className="filter-price">
            <span>{copy.min} / {copy.max}</span>
            <div className="filter-price-row">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                placeholder={copy.min}
                value={minDraft}
                onChange={(event) => setMinDraft(event.target.value)}
                disabled={tab === "books"}
                aria-label={copy.min}
              />
              <input
                type="number"
                inputMode="numeric"
                min={0}
                placeholder={copy.max}
                value={maxDraft}
                onChange={(event) => setMaxDraft(event.target.value)}
                disabled={tab === "books"}
                aria-label={copy.max}
              />
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={applyPrice}
              disabled={tab === "books"}
            >
              {copy.applyPrice}
            </Button>
          </div>

          <button type="button" className="filter-clear" onClick={clearFilters} disabled={!hasFilters}>
            <X size={14} /> {copy.clear}
          </button>
          <p className="filter-footnote">{copy.summary}</p>
        </aside>

        <section className="results-pane">
          {hasFilters && (
            <div className="active-filters">
              {q && (
                <button type="button" className="filter-chip" onClick={() => submitSearch("")}>
                  «{q}» <X size={12} />
                </button>
              )}
              {category && (
                <button type="button" className="filter-chip" onClick={() => update({ category: null })}>
                  {categories.find((entry) => String(entry.id) === category)?.name ?? category}
                  <X size={12} />
                </button>
              )}
              {language && (
                <button type="button" className="filter-chip" onClick={() => update({ language: null })}>
                  {language === "fa" ? (lang === "fa" ? "فارسی" : "Persian") : lang === "fa" ? "انگلیسی" : "English"}
                  <X size={12} />
                </button>
              )}
              {condition && (
                <button type="button" className="filter-chip" onClick={() => update({ condition: null })}>
                  {t(`condition.${condition as (typeof conditionKeys)[number]}`)} <X size={12} />
                </button>
              )}
              {(minPrice || maxPrice) && (
                <button type="button" className="filter-chip" onClick={() => update({ min: null, max: null })}>
                  {copy.min}: {minPrice || "0"} — {copy.max}: {maxPrice || "∞"} <X size={12} />
                </button>
              )}
            </div>
          )}

          <div className="results-summary">
            {state.data ? (
              <span>
                <strong>{formatNumber(count, locale)}</strong> {copy.results}
                {q && (
                  <>
                    {" "}
                    {copy.forQuery} «{q}»
                  </>
                )}
              </span>
            ) : (
              <span>{copy.summary}</span>
            )}
            {tab === "listings" ? (
              <Link to="/search?tab=listings" className="text-link">
                {copy.seeAllListings} <ArrowUpRight size={14} />
              </Link>
            ) : (
              <Link to="/catalog" className="text-link">
                {copy.seeAllBooks} <ArrowUpRight size={14} />
              </Link>
            )}
          </div>

          {state.loading ? (
            <LoadingState rows={4} />
          ) : state.error ? (
            <ErrorState error={state.error} onRetry={state.reload} />
          ) : count === 0 ? (
            <div className="results-empty">
              <EmptyState
                title={tab === "books" ? copy.noResultsTitle : copy.noListingsTitle}
                body={tab === "books" ? copy.noResultsBody : copy.noListingsBody}
                action={
                  <div className="chip-row center">
                    {POPULAR[lang].map((entry) => (
                      <button
                        key={entry}
                        type="button"
                        className="chip"
                        onClick={() => submitSearch(entry)}
                      >
                        <Search size={12} /> {entry}
                      </button>
                    ))}
                  </div>
                }
              />
            </div>
          ) : tab === "books" ? (
            <>
              <div className="book-grid">
                {booksState.data!.results.map((book) => (
                  <BookCard
                    key={book.id}
                    book={book}
                    categoryName={book.category_name}
                  />
                ))}
              </div>
              <Pagination
                page={page}
                count={count}
                pageSize={PAGE_SIZE}
                onChange={(next) => update({ page: String(next) }, false)}
              />
            </>
          ) : (
            <>
              <div className="listing-grid">
                {listingsState.data!.results.map((listing) => (
                  <ListingCard key={listing.id} listing={listing} />
                ))}
              </div>
              <Pagination
                page={page}
                count={count}
                pageSize={PAGE_SIZE}
                onChange={(next) => update({ page: String(next) }, false)}
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function SelectSort({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  label: string;
}) {
  return (
    <label className="sort-select">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} aria-label={label}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function CatalogPage() {
  const { t, lang, locale } = useI18n();
  useDocumentTitle(t("nav.catalog"));
  const { params, update } = useQueryState();
  const category = params.get("category") ?? "";
  const language = params.get("language") ?? "";
  const q = params.get("q") ?? "";
  const sort = params.get("sort") ?? "title";
  const page = Math.max(1, Number(params.get("page") ?? "1") || 1);
  const [term, setTerm] = useState(q);

  useEffect(() => setTerm(q), [q]);

  const copy = {
    fa: {
      eyebrow: "کتابخانهٔ کمپس‌بوک",
      title: "کاتالوگ کتاب‌ها",
      lede: "کتاب، نسخه و آگهی سه لایهٔ جداست. اینجا کتاب‌ها را مرور کنید؛ قیمت و وضعیت واقعی هر نسخه در آگهی دیده می‌شود.",
      all: "همهٔ کتاب‌ها",
      categories: "قفسه‌ها",
      language: "زبان",
      sort: "ترتیب",
      titleSort: "عنوان",
      newest: "تازه‌ترین",
      results: "کتاب",
      empty: "کتابی با این فیلترها نیست",
      emptyBody: "دسته یا زبان دیگری را امتحان کنید.",
      noCategory: "همه",
      categoryNote: "فیلتر دسته دقیقاً همان دستهٔ انتخاب‌شده را برمی‌گرداند؛ شامل زیرشاخه‌ها نمی‌شود.",
      catalogNote: "جلدهای نمایشی تایپوگرافیک‌اند؛ API فیلد تصویر جلد ندارد.",
      total: "کتاب در کاتالوگ",
    },
    en: {
      eyebrow: "The CampusBook library",
      title: "Book catalog",
      lede: "Book, edition and listing are three separate layers. Browse books here; real price and condition appear on each listing.",
      all: "All books",
      categories: "Shelves",
      language: "Language",
      sort: "Sort",
      titleSort: "Title",
      newest: "Newest",
      results: "books",
      empty: "No book matches these filters",
      emptyBody: "Try another category or language.",
      noCategory: "All",
      categoryNote: "The category filter returns exactly the selected category; it does not include descendants.",
      catalogNote: "Covers are typographic; the API has no cover image field.",
      total: "books in the catalog",
    },
  }[lang];

  const categoriesState = useAsync(() => catalogApi.categories({ page_size: 100 }), []);
  const booksState = useAsync(
    () =>
      catalogApi.books({
        category: category || undefined,
        language: language || undefined,
        search: q || undefined,
        ordering: sort || undefined,
        page,
        page_size: 24,
      }),
    [category, language, q, sort, page],
  );

  const categories = categoryOptions(categoriesState.data?.results ?? []);
  const selected = categories.find((entry) => String(entry.id) === category);
  const count = booksState.data?.count ?? 0;

  return (
    <div className="route-view container catalog-page">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={selected ? selected.name : copy.title}
        description={copy.lede}
        actions={
          <div className="catalog-summary">
            <strong>{formatNumber(count, locale)}</strong>
            <span>{copy.total}</span>
          </div>
        }
      >
        <div className="page-header-search">
          <SearchBox
            value={term}
            onChange={setTerm}
            onSubmit={() => update({ q: term || null })}
            placeholder={t("nav.searchPlaceholder")}
          />
        </div>
      </PageHeader>

      <div className="catalog-layout">
        <aside className="catalog-rail" aria-label={copy.categories}>
          <div className="rail-head">
            <h2>
              <Library size={17} /> {copy.categories}
            </h2>
            <Badge tone="accent">{formatNumber(categories.length, locale)}</Badge>
          </div>
          <button
            type="button"
            className={`rail-item ${!category ? "active" : ""}`}
            onClick={() => update({ category: null })}
          >
            {copy.all}
          </button>
          {categoriesState.loading && <LoadingState rows={4} compact />}
          {categories.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={`rail-item ${String(entry.id) === category ? "active" : ""} ${entry.parent ? "child" : ""}`}
              onClick={() => update({ category: String(entry.id) })}
            >
              {entry.name}
            </button>
          ))}
          <p className="rail-note">{copy.categoryNote}</p>
        </aside>

        <section className="catalog-main">
          <div className="catalog-toolbar">
            <div className="catalog-mobile-cats">
              <select
                value={category}
                onChange={(event) => update({ category: event.target.value || null })}
                aria-label={copy.categories}
              >
                <option value="">{copy.all}</option>
                {categories.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
              </select>
            </div>
            <label className="toolbar-select">
              <span>{copy.language}</span>
              <select
                value={language}
                onChange={(event) => update({ language: event.target.value || null })}
              >
                <option value="">{copy.noCategory}</option>
                <option value="fa">{lang === "fa" ? "فارسی" : "Persian"}</option>
                <option value="en">{lang === "fa" ? "انگلیسی" : "English"}</option>
              </select>
            </label>
            <label className="toolbar-select">
              <span>{copy.sort}</span>
              <select
                value={sort}
                onChange={(event) => update({ sort: event.target.value || "title" })}
              >
                <option value="title">{copy.titleSort}</option>
                <option value="-created_at">{copy.newest}</option>
              </select>
            </label>
            {(category || language || q) && (
              <button
                type="button"
                className="filter-clear inline"
                onClick={() => update({ category: null, language: null, q: null, page: null })}
              >
                <X size={14} /> {t("action.clearFilters")}
              </button>
            )}
          </div>

          {booksState.loading ? (
            <LoadingState rows={5} />
          ) : booksState.error ? (
            <ErrorState error={booksState.error} onRetry={booksState.reload} />
          ) : count === 0 ? (
            <EmptyState title={copy.empty} body={copy.emptyBody} icon={<Compass size={22} />} />
          ) : (
            <>
              <div className="book-grid catalog-grid">
                {booksState.data!.results.map((book) => (
                  <BookCard key={book.id} book={book} categoryName={book.category_name} />
                ))}
              </div>
              <Pagination
                page={page}
                count={count}
                pageSize={24}
                onChange={(next) => update({ page: String(next) }, false)}
              />
            </>
          )}
          <p className="catalog-footnote">
            <Sparkles size={13} /> {copy.catalogNote}
          </p>
        </section>
      </div>
    </div>
  );
}

export function DiscoverPage() {
  const { t, lang, locale } = useI18n();
  useDocumentTitle(t("nav.discover"));

  const copy = {
    fa: {
      eyebrow: "CampusBook / جهان غیردرسی",
      title: "کتاب‌هایی فراتر از درس",
      lede: "اینجا قفسهٔ کنجکاوی است: ادبیات، هنر، تاریخ، فلسفه و هر موضوعی که در کاتالوگ واقعی ثبت شده باشد. درس تمام می‌شود؛ کنجکاوی نه.",
      scroll: "به قفسه‌ها بروید",
      shelves: "قفسه‌های این جهان",
      dataNote: "این صفحه از همان کاتالوگ واقعی CampusBook ساخته شده است؛ هیچ کتاب یا موضوعی برای پر کردن صفحه ساخته نشده.",
      empty: "کاتالوگ فعلی هنوز کتابی برای این جهان ندارد",
      cta: "کاتالوگ کامل",
      books: "کتاب",
    },
    en: {
      eyebrow: "CampusBook / Beyond coursework",
      title: "Books beyond the syllabus",
      lede: "This is the shelf of curiosity: literature, art, history, philosophy and every subject present in the real catalog. Courses end; curiosity does not.",
      scroll: "Jump to the shelves",
      shelves: "Shelves in this world",
      dataNote: "This page is built from the same live CampusBook catalog; no book or subject has been invented to fill it.",
      empty: "The current catalog has no books for this world yet",
      cta: "Full catalog",
      books: "books",
    },
  }[lang];

  const booksState = useAsync(() => catalogApi.books({ page_size: 100, ordering: "title" }), []);
  const categoriesState = useAsync(() => catalogApi.categories({ page_size: 100 }), []);

  const groups = useMemo(() => {
    const books = booksState.data?.results ?? [];
    const categories = categoriesState.data?.results ?? [];
    return categories
      .map((category) => ({
        category,
        books: books.filter((book) => book.category === category.id),
      }))
      .filter((group) => group.books.length > 0)
      .sort((a, b) => b.books.length - a.books.length)
      .slice(0, 8);
  }, [booksState.data, categoriesState.data]);

  return (
    <div className="route-view discover-page">
      <section className="discover-hero">
        <img src="/assets/astronaut-promo.jpg" alt="" className="discover-hero-image" />
        <div className="discover-hero-veil" aria-hidden="true" />
        <div className="container discover-hero-inner">
          <span className="eyebrow">
            <Telescope size={15} /> {copy.eyebrow}
          </span>
          <h1>{copy.title}</h1>
          <p>{copy.lede}</p>
          <div className="discover-actions">
            <a href="#discover-shelves" className="btn btn-primary btn-lg">
              {copy.scroll} <ArrowUpRight size={17} />
            </a>
            <Link to="/catalog" className="btn btn-secondary btn-lg">
              {copy.cta}
            </Link>
          </div>
          <div className="discover-stars" aria-hidden="true">
            <span /><span /><span /><span /><span />
          </div>
        </div>
      </section>

      <div className="container discover-body" id="discover-shelves">
        <Reveal>
          <div className="discover-manifesto">
            <span className="discover-index">∞</span>
            <p>{copy.dataNote}</p>
            <Badge tone="accent">
              {formatNumber(booksState.data?.count ?? 0, locale)} {copy.books}
            </Badge>
          </div>
        </Reveal>

        {booksState.loading || categoriesState.loading ? (
          <LoadingState rows={5} />
        ) : booksState.error ? (
          <ErrorState error={booksState.error} onRetry={booksState.reload} />
        ) : categoriesState.error ? (
          <ErrorState error={categoriesState.error} onRetry={categoriesState.reload} />
        ) : groups.length === 0 ? (
          <EmptyState
            title={copy.empty}
            action={
              <Link to="/catalog" className="btn btn-secondary btn-sm">
                {copy.cta}
              </Link>
            }
          />
        ) : (
          <div className="discover-shelves">
            {groups.map((group, index) => (
              <Reveal key={group.category.id} delay={index * 30}>
                <section className="discover-shelf">
                  <header className="discover-shelf-head">
                    <div>
                      <span className="discover-shelf-number">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <h2>{group.category.name}</h2>
                      <p>
                        {formatNumber(group.books.length, locale)} {copy.books}
                      </p>
                    </div>
                    <Link
                      to={`/catalog?category=${group.category.id}`}
                      className="btn btn-ghost btn-sm"
                    >
                      {t("action.viewAll")} <ArrowUpRight size={14} />
                    </Link>
                  </header>
                  <div className="shelf">
                    <div className="shelf-scroll">
                      <div className="shelf-track shelf-books">
                        {group.books.slice(0, 10).map((book) => (
                          <BookCard
                            key={book.id}
                            book={book}
                            categoryName={group.category.name}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </section>
              </Reveal>
            ))}
          </div>
        )}
      </div>

      <section className="container discover-end">
        <Reveal>
          <div className="discover-end-card">
            <span className="eyebrow">
              <Sparkles size={14} /> {copy.shelves}
            </span>
            <h2>{lang === "fa" ? "قفسه بعدی را خودت انتخاب کن" : "Choose your next shelf"}</h2>
            <p>{copy.dataNote}</p>
            <Link to="/catalog" className="btn btn-primary">
              {copy.cta} <ArrowUpRight size={16} />
            </Link>
          </div>
        </Reveal>
      </section>
    </div>
  );
}

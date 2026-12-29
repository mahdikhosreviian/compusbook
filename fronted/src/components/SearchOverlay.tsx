import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useI18n } from "../i18n/I18nContext";
import { useCatalogIndex } from "../hooks/useCatalogIndex";
import { usePersistentState } from "../hooks/useUtilities";
import { ProductSearchResults } from "./SearchResults";
import { IconArrowLeft, IconSearch } from "./Icons";

export function SearchOverlay({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const index = useCatalogIndex(open);
  const [query, setQuery] = useState("");
  const [recent, setRecent] = usePersistentState<string[]>(
    "campusbook.search.recent",
    [],
  );
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const trimmed = query.trim();

  const results = useMemo(() => {
    if (!trimmed) return [];
    const needle = trimmed.toLowerCase();
    return index.books
      .filter(
        (book) =>
          book.title.toLowerCase().includes(needle) ||
          book.author.toLowerCase().includes(needle) ||
          (book.isbn ?? "").includes(needle),
      )
      .slice(0, 6);
  }, [index.books, trimmed]);

  const categories = useMemo(() => {
    if (trimmed) {
      const needle = trimmed.toLowerCase();
      return index.categories
        .filter((category) => category.name.toLowerCase().includes(needle))
        .slice(0, 5);
    }
    return index.fieldCategories
      .map((entry) => entry.category)
      .filter((category): category is NonNullable<typeof category> => Boolean(category))
      .slice(0, 7);
  }, [index.categories, index.fieldCategories, trimmed]);

  const submit = (value: string) => {
    const next = value.trim();
    if (!next) return;
    setRecent((current) => [next, ...current.filter((entry) => entry !== next)].slice(0, 6));
    navigate(`/search?q=${encodeURIComponent(next)}`);
    onClose();
  };

  if (!open) return null;

  return (
    <div
      className="search-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t("search.title")}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="search-overlay__panel">
        <div className="search-overlay__head">
          <IconSearch size={20} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("search.placeholder")}
            aria-label={t("search.placeholder")}
            onKeyDown={(event) => {
              if (event.key === "Enter") submit(query);
            }}
          />
          <button type="button" className="search-overlay__esc" onClick={onClose}>
            ESC
          </button>
        </div>

        <div className="search-overlay__body">
          {trimmed ? (
            <div className="search-overlay__section">
              <div className="search-overlay__label">
                <span>{t("search.quickResults")}</span>
                <button type="button" className="link-arrow" onClick={() => submit(query)}>
                  {t("search.viewAll")} <IconArrowLeft size={13} />
                </button>
              </div>
              <ProductSearchResults
                books={results}
                categories={categories}
                query={trimmed}
                onNavigate={onClose}
              />
            </div>
          ) : (
            <>
              {recent.length > 0 ? (
                <div className="search-overlay__section">
                  <div className="search-overlay__label">
                    <span>{t("search.recent")}</span>
                    <button
                      type="button"
                      className="link-arrow"
                      onClick={() => setRecent([])}
                    >
                      {t("common.delete")}
                    </button>
                  </div>
                  <div className="search-overlay__chips">
                    {recent.map((entry) => (
                      <button
                        key={entry}
                        type="button"
                        className="search-chip"
                        onClick={() => submit(entry)}
                      >
                        {entry}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="search-overlay__section">
                <div className="search-overlay__label">
                  <span>{t("common.categories")}</span>
                </div>
                <div className="search-overlay__chips">
                  {categories.map((category) => (
                    <button
                      key={category.id}
                      type="button"
                      className="search-chip"
                      onClick={() => {
                        navigate(`/search?category=${category.id}`);
                        onClose();
                      }}
                    >
                      {category.name}
                    </button>
                  ))}
                  {categories.length === 0 ? (
                    <span className="muted small">{t("common.loading")}</span>
                  ) : null}
                </div>
              </div>

              <div className="search-overlay__section">
                <div className="search-overlay__label">
                  <span>{t("home.newBooks")}</span>
                  <button
                    type="button"
                    className="link-arrow"
                    onClick={() => {
                      navigate("/search");
                      onClose();
                    }}
                  >
                    {t("common.viewAll")}
                  </button>
                </div>
                <div className="search-overlay__chips">
                  {index.books.slice(0, 6).map((book) => (
                    <button
                      key={book.id}
                      type="button"
                      className="search-chip"
                      onClick={() => {
                        navigate(`/books/${book.id}`);
                        onClose();
                      }}
                    >
                      {book.title}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="search-overlay__foot">
          <span className="search-overlay__hint">
            <kbd>/</kbd>
            {t("search.escapeHint")}
          </span>
          <span>{t("search.backendFiltersNote")}</span>
        </div>
      </div>
    </div>
  );
}

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, Clock3, Search, Sparkles, X } from "lucide-react";
import { catalogApi } from "../api/endpoints";
import type { Book } from "../api/types";
import { useI18n } from "../lib/i18n";
import { useAsync, useDebounced } from "../lib/useAsync";
import { CatalogCover } from "./cards";

const RECENT_KEY = "campusbook.v2.recent-searches";

function readRecent(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is string => typeof entry === "string").slice(0, 5)
      : [];
  } catch {
    return [];
  }
}

function saveRecent(query: string) {
  try {
    const current = readRecent().filter((entry) => entry !== query);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify([query, ...current].slice(0, 5)));
  } catch {
    /* ignore */
  }
}

const SUGGESTIONS = {
  fa: ["ریاضی", "فیزیک", "شیمی", "برنامه‌نویسی", "ادبیات", "تاریخ"],
  en: ["Mathematics", "Physics", "Chemistry", "Programming", "Literature", "History"],
};

export function SearchOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const [cursor, setCursor] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounced = useDebounced(query.trim(), 320);

  const bookState = useAsync(
    async () => {
      if (!open || debounced.length < 2) return null;
      return catalogApi.books({ search: debounced, page_size: 6 });
    },
    [debounced, open],
  );

  const categoryState = useAsync(
    async () => {
      if (!open) return null;
      return catalogApi.categories({ page_size: 7 });
    },
    [open],
  );

  useEffect(() => {
    if (!open) return;
    setRecent(readRecent());
    setQuery("");
    setCursor(-1);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const results = useMemo<Book[]>(
    () => bookState.data?.results ?? [],
    [bookState.data],
  );

  const submit = (value: string) => {
    const term = value.trim();
    if (!term) return;
    saveRecent(term);
    onClose();
    navigate(`/search?q=${encodeURIComponent(term)}`);
  };

  const onInputKey = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setCursor((current) => Math.min(results.length - 1, current + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setCursor((current) => Math.max(-1, current - 1));
    } else if (event.key === "Enter" && cursor >= 0 && results[cursor]) {
      event.preventDefault();
      onClose();
      navigate(`/books/${results[cursor].id}`);
    }
  };

  if (!open) return null;

  return createPortal(
    <div className="search-layer">
      <button type="button" className="search-backdrop" onClick={onClose} aria-label={t("action.close")} />
      <div className="search-panel" role="dialog" aria-modal="true" aria-label={t("nav.search")}>
        <div className="search-panel-input">
          <Search size={20} aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setCursor(-1);
            }}
            onKeyDown={onInputKey}
            placeholder={t("nav.searchPlaceholder")}
            aria-label={t("search.queryLabel")}
            type="search"
          />
          {query && (
            <button
              type="button"
              className="icon-btn tiny"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              aria-label={t("action.clear")}
            >
              <X size={15} />
            </button>
          )}
          <kbd>ESC</kbd>
        </div>

        <div className="search-panel-body">
          {query.trim().length >= 2 ? (
            <div className="search-results">
              <div className="search-result-head">
                <span>{t("search.books")}</span>
                <button type="button" className="text-link" onClick={() => submit(query)}>
                  {t("action.viewAll")} <ArrowUpRight size={14} />
                </button>
              </div>
              {bookState.loading ? (
                <div className="search-loading">
                  <span className="skeleton-line" />
                  <span className="skeleton-line short" />
                </div>
              ) : results.length > 0 ? (
                <ul role="listbox" aria-label={t("search.books")}>
                  {results.map((book, index) => (
                    <li key={book.id} role="option" aria-selected={cursor === index}>
                      <button
                        type="button"
                        className={`search-result ${cursor === index ? "active" : ""}`}
                        onClick={() => {
                          saveRecent(query);
                          onClose();
                          navigate(`/books/${book.id}`);
                        }}
                        onMouseEnter={() => setCursor(index)}
                      >
                        <CatalogCover
                          title={book.title}
                          author={book.author}
                          seed={book.id}
                          compact
                          className="search-result-cover"
                        />
                        <span className="search-result-copy">
                          <strong>{book.title}</strong>
                          <span>{book.author}</span>
                          <small>
                            {book.editions.length} {t("common.edition")}
                          </small>
                        </span>
                        <ArrowUpRight size={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="search-no-results">
                  <Sparkles size={20} />
                  <strong>{t("search.noResults")}</strong>
                  <p>{t("state.emptyBody")}</p>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => submit(query)}>
                    {t("search.inCatalog")}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="search-suggest">
              {recent.length > 0 && (
                <section>
                  <h3>
                    <Clock3 size={15} /> {t("search.recent")}
                  </h3>
                  <div className="chip-row">
                    {recent.map((entry) => (
                      <button
                        key={entry}
                        type="button"
                        className="chip"
                        onClick={() => setQuery(entry)}
                      >
                        {entry}
                      </button>
                    ))}
                  </div>
                </section>
              )}
              <section>
                <h3>
                  <Sparkles size={15} /> {t("search.suggestions")}
                </h3>
                <div className="chip-row">
                  {SUGGESTIONS[lang].map((entry) => (
                    <button
                      key={entry}
                      type="button"
                      className="chip"
                      onClick={() => submit(entry)}
                    >
                      {entry}
                    </button>
                  ))}
                </div>
              </section>
              <section>
                <h3>{t("shelf.categories")}</h3>
                {categoryState.loading ? (
                  <div className="chip-row">
                    <span className="chip skeleton-chip" />
                    <span className="chip skeleton-chip" />
                    <span className="chip skeleton-chip" />
                  </div>
                ) : (
                  <div className="chip-row">
                    {(categoryState.data?.results ?? []).map((category) => (
                      <button
                        key={category.id}
                        type="button"
                        className="chip"
                        onClick={() => {
                          onClose();
                          navigate(`/catalog?category=${category.id}`);
                        }}
                      >
                        {category.name}
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
        <div className="search-panel-foot">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> {lang === "fa" ? "انتخاب" : "to navigate"}
          </span>
          <span>
            <kbd>↵</kbd> {lang === "fa" ? "جست‌وجو" : "to search"}
          </span>
          <span className="search-foot-brand">CampusBook</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

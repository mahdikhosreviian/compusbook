import { Link } from "react-router-dom";
import type { Book, Category } from "../api/types";
import { useI18n } from "../i18n/I18nContext";
import { BookCover } from "./catalog/BookCover";
import { PriceDisplay } from "./ui/Badge";

export function ProductSearchResults({
  books,
  categories,
  query,
  onNavigate,
  priceByBook,
  emptyLabel,
}: {
  books: Book[];
  categories?: Category[];
  query: string;
  onNavigate?: () => void;
  priceByBook?: Map<number, number>;
  emptyLabel?: string;
}) {
  const { t } = useI18n();
  if (books.length === 0 && (!categories || categories.length === 0)) {
    return (
      <div className="empty-state empty-state--compact">
        <div>
          <p className="empty-state__title">{emptyLabel ?? t("search.noResults")}</p>
          <p className="empty-state__text">
            {query ? t("search.noResultsHint") : t("search.startHint")}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="search-overlay__results">
      {categories?.map((category) => (
        <Link
          key={`category-${category.id}`}
          to={`/search?category=${category.id}`}
          className="search-result"
          onClick={onNavigate}
        >
          <span className="search-result__cover" aria-hidden="true">
            <span className="badge badge--ice">{t("common.categories")}</span>
          </span>
          <span className="search-result__body">
            <span className="search-result__title">{category.name}</span>
            <span className="search-result__meta">{t("search.category")}</span>
          </span>
        </Link>
      ))}
      {books.map((book) => (
        <Link
          key={book.id}
          to={`/books/${book.id}`}
          className="search-result"
          onClick={onNavigate}
        >
          <span className="search-result__cover">
            <BookCover title={book.title} author={book.author} />
          </span>
          <span className="search-result__body">
            <span className="search-result__title">{book.title}</span>
            <span className="search-result__meta">{book.author}</span>
          </span>
          {priceByBook?.get(book.id) !== undefined ? (
            <span className="search-result__price">
              <PriceDisplay rial={priceByBook.get(book.id) as number} from size="sm" />
            </span>
          ) : null}
        </Link>
      ))}
    </div>
  );
}

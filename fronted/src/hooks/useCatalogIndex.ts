import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { catalogApi, listingsApi } from "../api/endpoints";
import type { Book, Category, Listing } from "../api/types";
import { FIELDS } from "../data/fields";

export type CatalogIndex = {
  categories: Category[];
  books: Book[];
  listings: Listing[];
  bookCount: number;
  listingCount: number;
  fetchedAt: number;
};

type CatalogDerived = CatalogIndex & {
  loading: boolean;
  error: unknown;
  reload: () => void;
  listingsByBook: Map<number, Listing[]>;
  listingsByEdition: Map<number, Listing[]>;
  minPriceByBook: Map<number, number>;
  activeCountByBook: Map<number, number>;
  unavailableBooks: Book[];
  categoryById: Map<number, Category>;
  fieldCategories: Array<{ fieldId: string; category: Category | null }>;
};

let cache: CatalogIndex | null = null;
let inflight: Promise<CatalogIndex> | null = null;
const CACHE_TTL = 30_000;

export function invalidateCatalogCache() {
  cache = null;
  inflight = null;
}

async function fetchIndex(signal?: AbortSignal): Promise<CatalogIndex> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL) return cache;
  if (inflight) return inflight;
  inflight = Promise.all([
    catalogApi.categories(),
    catalogApi.books({ ordering: "-created_at", page_size: 100 }),
    listingsApi.list({ status: "ACTIVE", page_size: 100 }),
  ])
    .then(([categories, books, listings]) => {
      const next: CatalogIndex = {
        categories: categories.results,
        books: books.results,
        listings: listings.results,
        bookCount: books.count,
        listingCount: listings.count,
        fetchedAt: Date.now(),
      };
      cache = next;
      return next;
    })
    .finally(() => {
      inflight = null;
    });
  if (signal) {
    signal.addEventListener("abort", () => {
      /* Promise.all has no cancel; the caller checks its own active flag. */
    });
  }
  return inflight;
}

function normalize(value: string): string {
  return value
    .replace(/[ي]/g, "ی")
    .replace(/[ك]/g, "ک")
    .replace(/\s+/g, " ")
    .trim();
}

export function useCatalogIndex(enabled = true): CatalogDerived {
  const [index, setIndex] = useState<CatalogIndex | null>(cache);
  const [loading, setLoading] = useState(!cache && enabled);
  const [error, setError] = useState<unknown>(null);
  const [nonce, setNonce] = useState(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(!cache);
    setError(null);
    fetchIndex()
      .then((next) => {
        if (!active || !mounted.current) return;
        setIndex(next);
      })
      .catch((caught) => {
        if (!active) return;
        setError(caught);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [enabled, nonce]);

  const reload = useCallback(() => {
    invalidateCatalogCache();
    setNonce((value) => value + 1);
  }, []);

  const derived = useMemo(() => {
    const empty: CatalogIndex = {
      categories: [],
      books: [],
      listings: [],
      bookCount: 0,
      listingCount: 0,
      fetchedAt: 0,
    };
    const source = index ?? empty;
    const listingsByBook = new Map<number, Listing[]>();
    const listingsByEdition = new Map<number, Listing[]>();
    const minPriceByBook = new Map<number, number>();
    const activeCountByBook = new Map<number, number>();

    for (const listing of source.listings) {
      const bookId = listing.book_edition.book;
      const editionId = listing.book_edition.id;
      const byBook = listingsByBook.get(bookId) ?? [];
      byBook.push(listing);
      listingsByBook.set(bookId, byBook);
      const byEdition = listingsByEdition.get(editionId) ?? [];
      byEdition.push(listing);
      listingsByEdition.set(editionId, byEdition);
      activeCountByBook.set(bookId, (activeCountByBook.get(bookId) ?? 0) + 1);
      const current = minPriceByBook.get(bookId);
      if (current === undefined || listing.price_rial < current) {
        minPriceByBook.set(bookId, listing.price_rial);
      }
    }

    const categoryById = new Map(
      source.categories.map((category) => [category.id, category]),
    );

    const fieldCategories = FIELDS.map((field) => {
      const wanted = normalize(field.title);
      const match =
        source.categories.find((category) => normalize(category.name) === wanted) ??
        source.categories.find((category) =>
          normalize(category.name).includes(wanted),
        ) ??
        source.categories.find((category) =>
          wanted.includes(normalize(category.name)),
        ) ??
        null;
      return { fieldId: field.id, category: match };
    });

    const unavailableBooks = source.books
      .filter((book) => !activeCountByBook.get(book.id))
      .slice(0, 20);

    return {
      ...source,
      listingsByBook,
      listingsByEdition,
      minPriceByBook,
      activeCountByBook,
      unavailableBooks,
      categoryById,
      fieldCategories,
    };
  }, [index]);

  return {
    ...derived,
    loading,
    error,
    reload,
  };
}

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type WishlistState = {
  books: number[];
  listings: number[];
};

type WishlistValue = WishlistState & {
  isBookSaved: (id: number) => boolean;
  isListingSaved: (id: number) => boolean;
  toggleBook: (id: number) => boolean;
  toggleListing: (id: number) => boolean;
  removeBook: (id: number) => void;
  removeListing: (id: number) => void;
  clear: () => void;
};

const WishlistContext = createContext<WishlistValue | null>(null);
const STORAGE_KEY = "campusbook.wishlist.v1";

function readWishlist(): WishlistState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { books: [], listings: [] };
    const parsed = JSON.parse(raw) as Partial<WishlistState>;
    return {
      books: Array.isArray(parsed.books)
        ? parsed.books.filter((id): id is number => typeof id === "number")
        : [],
      listings: Array.isArray(parsed.listings)
        ? parsed.listings.filter((id): id is number => typeof id === "number")
        : [],
    };
  } catch {
    return { books: [], listings: [] };
  }
}

function persist(state: WishlistState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

export function WishlistProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WishlistState>(readWishlist);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setState(readWishlist());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const update = useCallback((next: WishlistState) => {
    persist(next);
    setState(next);
  }, []);

  const toggleBook = useCallback(
    (id: number) => {
      const saved = !state.books.includes(id);
      update({
        ...state,
        books: saved
          ? [...state.books, id]
          : state.books.filter((entry) => entry !== id),
      });
      return saved;
    },
    [state, update],
  );

  const toggleListing = useCallback(
    (id: number) => {
      const saved = !state.listings.includes(id);
      update({
        ...state,
        listings: saved
          ? [...state.listings, id]
          : state.listings.filter((entry) => entry !== id),
      });
      return saved;
    },
    [state, update],
  );

  const removeBook = useCallback(
    (id: number) =>
      update({ ...state, books: state.books.filter((entry) => entry !== id) }),
    [state, update],
  );

  const removeListing = useCallback(
    (id: number) =>
      update({
        ...state,
        listings: state.listings.filter((entry) => entry !== id),
      }),
    [state, update],
  );

  const clear = useCallback(
    () => update({ books: [], listings: [] }),
    [update],
  );

  const value = useMemo<WishlistValue>(
    () => ({
      ...state,
      isBookSaved: (id) => state.books.includes(id),
      isListingSaved: (id) => state.listings.includes(id),
      toggleBook,
      toggleListing,
      removeBook,
      removeListing,
      clear,
    }),
    [state, toggleBook, toggleListing, removeBook, removeListing, clear],
  );

  return (
    <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>
  );
}

export function useWishlist(): WishlistValue {
  const value = useContext(WishlistContext);
  if (!value) throw new Error("useWishlist must be used inside WishlistProvider");
  return value;
}

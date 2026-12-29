import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Listing } from "../api/types";

export type CartItem = {
  listingId: number;
  bookId: number | null;
  bookTitle: string;
  author: string;
  editionId: number;
  editionLabel: string;
  priceRial: number;
  sellerId: number;
  sellerName: string;
  image: string | null;
  status: Listing["status"];
  addedAt: string;
};

type CartValue = {
  items: CartItem[];
  count: number;
  subtotalRial: number;
  add: (listing: Listing) => void;
  remove: (listingId: number) => void;
  clear: () => void;
  has: (listingId: number) => boolean;
  replace: (items: CartItem[]) => void;
};

const CartContext = createContext<CartValue | null>(null);
const STORAGE_KEY = "campusbook.cart.v1";

function editionLabel(listing: Listing): string {
  const edition = listing.book_edition;
  const parts = [
    edition.publisher || null,
    edition.print_year ? String(edition.print_year) : null,
    edition.edition_number ? `#${edition.edition_number}` : null,
  ].filter(Boolean);
  return parts.join(" · ");
}

export function cartItemFromListing(listing: Listing): CartItem {
  const image =
    listing.images.find((entry) => entry.is_primary)?.image ||
    listing.images[0]?.image ||
    null;
  return {
    listingId: listing.id,
    bookId: listing.book_edition.book ?? null,
    bookTitle: listing.book_title,
    author: listing.author,
    editionId: listing.book_edition.id,
    editionLabel: editionLabel(listing),
    priceRial: listing.price_rial,
    sellerId: listing.seller.id,
    sellerName: listing.seller.display_name,
    image,
    status: listing.status,
    addedAt: new Date().toISOString(),
  };
}

function readCart(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CartItem =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as CartItem).listingId === "number" &&
        typeof (item as CartItem).priceRial === "number",
    );
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(readCart);

  const persist = useCallback((next: CartItem[]) => {
    setItems(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setItems(readCart());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const add = useCallback(
    (listing: Listing) => {
      setItems((current) => {
        if (current.some((item) => item.listingId === listing.id)) {
          return current;
        }
        const next = [...current, cartItemFromListing(listing)];
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    },
    [],
  );

  const remove = useCallback((listingId: number) => {
    setItems((current) => {
      const next = current.filter((item) => item.listingId !== listingId);
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const clear = useCallback(() => persist([]), [persist]);
  const replace = useCallback((next: CartItem[]) => persist(next), [persist]);
  const has = useCallback(
    (listingId: number) => items.some((item) => item.listingId === listingId),
    [items],
  );

  const subtotalRial = items.reduce((sum, item) => sum + item.priceRial, 0);

  const value = useMemo<CartValue>(
    () => ({
      items,
      count: items.length,
      subtotalRial,
      add,
      remove,
      clear,
      has,
      replace,
    }),
    [items, subtotalRial, add, remove, clear, has, replace],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartValue {
  const value = useContext(CartContext);
  if (!value) throw new Error("useCart must be used inside CartProvider");
  return value;
}

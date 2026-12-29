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

export type SelectionItem = {
  listingId: number;
  editionId: number;
  bookId: number;
  title: string;
  author: string;
  editionLabel: string;
  sellerId: number;
  sellerName: string;
  priceRial: number;
  image: string | null;
  condition: Listing["condition"];
  status: Listing["status"];
  addedAt: string;
};

type CartValue = {
  items: SelectionItem[];
  count: number;
  has: (listingId: number) => boolean;
  add: (listing: Listing) => boolean;
  remove: (listingId: number) => void;
  clear: () => void;
  replace: (items: SelectionItem[]) => void;
};

const CartContext = createContext<CartValue | null>(null);
const CART_KEY = "campusbook.v2.selection";
const MAX_ITEMS = 12;

function toItem(listing: Listing): SelectionItem {
  const primary =
    listing.images.find((image) => image.is_primary) ?? listing.images[0] ?? null;
  return {
    listingId: listing.id,
    editionId: listing.book_edition.id,
    bookId: listing.book_edition.book,
    title: listing.book_title,
    author: listing.author,
    editionLabel: listing.book_edition.edition_number,
    sellerId: listing.seller.id,
    sellerName: listing.seller.display_name,
    priceRial: listing.price_rial,
    image: primary?.image ?? null,
    condition: listing.condition,
    status: listing.status,
    addedAt: new Date().toISOString(),
  };
}

function readCart(): SelectionItem[] {
  try {
    const raw = window.localStorage.getItem(CART_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry): entry is SelectionItem => {
        if (!entry || typeof entry !== "object") return false;
        const item = entry as Partial<SelectionItem>;
        return (
          typeof item.listingId === "number" &&
          typeof item.priceRial === "number" &&
          typeof item.title === "string"
        );
      })
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<SelectionItem[]>(readCart);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_KEY, JSON.stringify(items));
    } catch {
      /* ignore */
    }
  }, [items]);

  const has = useCallback(
    (listingId: number) => items.some((item) => item.listingId === listingId),
    [items],
  );

  const add = useCallback(
    (listing: Listing) => {
      if (items.some((item) => item.listingId === listing.id)) return true;
      if (items.length >= MAX_ITEMS) return false;
      setItems([...items, toItem(listing)]);
      return true;
    },
    [items],
  );

  const remove = useCallback((listingId: number) => {
    setItems((current) => current.filter((item) => item.listingId !== listingId));
  }, []);

  const clear = useCallback(() => setItems([]), []);
  const replace = useCallback((next: SelectionItem[]) => setItems(next.slice(0, MAX_ITEMS)), []);

  const value = useMemo<CartValue>(
    () => ({ items, count: items.length, has, add, remove, clear, replace }),
    [items, has, add, remove, clear, replace],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartValue {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside CartProvider");
  return context;
}

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  BookOpen,
  ImageOff,
  ShoppingBag,
  Sparkles,
  UserRoundCheck,
} from "lucide-react";
import type { Book, BookEdition, Category, Listing } from "../api/types";
import { useI18n } from "../lib/i18n";
import { formatCondition, formatListingStatus, formatMoney } from "../lib/format";
import { useCart } from "../lib/cart";
import { useToast } from "../lib/toast";
import { useReducedMotion } from "../lib/useAsync";
import { Badge, ConditionBadge, ListingStatusBadge, Money } from "./ui";

function hashString(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) % 997;
  }
  return Math.abs(hash);
}

export function CatalogCover({
  title,
  author,
  editionLabel,
  publisher,
  seed,
  compact = false,
  className = "",
}: {
  title: string;
  author: string;
  editionLabel?: string;
  publisher?: string;
  seed: string | number;
  compact?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  const pattern = typeof seed === "number" ? seed % 6 : hashString(String(seed)) % 6;
  return (
    <div className={`catalog-cover cover-pattern-${pattern} ${compact ? "compact" : ""} ${className}`}>
      <span className="cover-orbit" aria-hidden="true" />
      <span className="cover-stars" aria-hidden="true" />
      <span className="cover-brand">CampusBook</span>
      <span className="cover-title">{title}</span>
      <span className="cover-author">{author}</span>
      <span className="cover-meta">
        {editionLabel ? `${t("common.edition")} ${editionLabel}` : publisher || ""}
      </span>
      <span className="cover-spine" aria-hidden="true" />
    </div>
  );
}

export function TiltCard({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  const onMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (reduced || event.pointerType !== "mouse") return;
      const node = ref.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      const px = (event.clientX - rect.left) / rect.width;
      const py = (event.clientY - rect.top) / rect.height;
      node.style.setProperty("--tilt-x", `${(0.5 - py) * 5}deg`);
      node.style.setProperty("--tilt-y", `${(px - 0.5) * 6}deg`);
      node.style.setProperty("--glow-x", `${px * 100}%`);
      node.style.setProperty("--glow-y", `${py * 100}%`);
    },
    [reduced],
  );

  const onLeave = useCallback(() => {
    const node = ref.current;
    if (!node) return;
    node.style.setProperty("--tilt-x", "0deg");
    node.style.setProperty("--tilt-y", "0deg");
  }, []);

  return (
    <div
      ref={ref}
      className={`tilt-card ${className}`}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
    >
      {children}
    </div>
  );
}

export function BookCard({ book, categoryName }: { book: Book; categoryName?: string }) {
  const { t, locale } = useI18n();
  const languages = Array.from(new Set(book.editions.map((edition) => edition.language))).filter(
    Boolean,
  );
  return (
    <TiltCard className="book-card">
      <Link to={`/books/${book.id}`} className="book-card-link" aria-label={book.title}>
        <CatalogCover
          title={book.title}
          author={book.author}
          editionLabel={book.editions[0]?.edition_number}
          publisher={book.editions[0]?.publisher}
          seed={book.id}
        />
        <div className="book-card-body">
          <div className="book-card-topline">
            {categoryName ? <Badge tone="accent">{categoryName}</Badge> : <span />}
            <span className="book-edition-count">
              {book.editions.length > 0
                ? `${new Intl.NumberFormat(locale).format(book.editions.length)} ${t("common.edition")}`
                : t("common.unavailable")}
            </span>
          </div>
          <h3>{book.title}</h3>
          <p className="book-author">{book.author}</p>
          <div className="book-card-foot">
            <span className="muted small">
              {languages.length > 0 ? languages.slice(0, 2).join(" · ") : t("state.none")}
            </span>
            <span className="text-link">
              {t("action.details")} <ArrowUpRight size={14} />
            </span>
          </div>
        </div>
      </Link>
    </TiltCard>
  );
}

export function CompactBookRow({ book }: { book: Book }) {
  const { t } = useI18n();
  return (
    <Link to={`/books/${book.id}`} className="compact-book">
      <CatalogCover
        title={book.title}
        author={book.author}
        seed={book.id}
        compact
        editionLabel={book.editions[0]?.edition_number}
      />
      <div>
        <strong>{book.title}</strong>
        <span>{book.author}</span>
        <small>
          {book.editions.length} {t("common.edition")}
        </small>
      </div>
      <ArrowUpRight size={16} className="compact-arrow" />
    </Link>
  );
}

export function ListingCard({
  listing,
  onAdd,
  showStatus = false,
}: {
  listing: Listing;
  onAdd?: (listing: Listing) => void;
  showStatus?: boolean;
}) {
  const { t, locale } = useI18n();
  const cart = useCart();
  const toast = useToast();
  const primary = listing.images.find((image) => image.is_primary) ?? listing.images[0];
  const isActive = listing.status === "ACTIVE";
  const inCart = cart.has(listing.id);

  const handleAdd = () => {
    if (onAdd) {
      onAdd(listing);
      return;
    }
    const ok = cart.add(listing);
    toast.push(
      ok
        ? `${listing.book_title} ${t("action.addToCart")}`
        : t("state.emptyBody"),
      ok ? "success" : "error",
    );
  };

  return (
    <TiltCard className="listing-card">
      <Link to={`/listings/${listing.id}`} className="listing-cover-wrap" aria-label={listing.book_title}>
        {primary ? (
          <img
            src={primary.image}
            alt={`${listing.book_title} — ${formatCondition(listing.condition, t)}`}
            loading="lazy"
            className="listing-photo"
          />
        ) : (
          <div className="listing-photo-fallback">
            <CatalogCover
              title={listing.book_title}
              author={listing.author}
              editionLabel={listing.book_edition.edition_number}
              publisher={listing.book_edition.publisher}
              seed={listing.book_edition.id}
            />
            <span className="photo-missing">
              <ImageOff size={14} /> {t("state.none")}
            </span>
          </div>
        )}
        <div className="listing-top-badges">
          <ConditionBadge label={formatCondition(listing.condition, t)} />
          {showStatus && (
            <ListingStatusBadge
              status={listing.status}
              label={formatListingStatus(listing.status, t)}
            />
          )}
        </div>
      </Link>
      <div className="listing-card-body">
        <div className="listing-title-row">
          <Link to={`/listings/${listing.id}`} className="listing-title">
            {listing.book_title}
          </Link>
          <span className="listing-price">{formatMoney(listing.price_rial, locale, t("common.rial"))}</span>
        </div>
        <p className="listing-author">{listing.author}</p>
        <p className="listing-edition">
          {listing.book_edition.publisher || t("state.none")}
          {listing.book_edition.print_year ? ` · ${listing.book_edition.print_year}` : ""}
        </p>
        <div className="listing-seller">
          <span className={`seller-dot ${listing.seller.is_verified_student ? "verified" : ""}`}>
            {listing.seller.is_verified_student ? <UserRoundCheck size={13} /> : <BookOpen size={13} />}
          </span>
          <span>{listing.seller.display_name}</span>
          {listing.seller.is_verified_student && (
            <span className="verified-label">{t("common.verifiedSeller")}</span>
          )}
        </div>
        <div className="listing-card-actions">
          <button
            type="button"
            className={`btn btn-sm ${inCart ? "btn-quiet" : "btn-secondary"}`}
            onClick={handleAdd}
            disabled={!isActive}
          >
            <ShoppingBag size={15} />
            {inCart ? t("action.goToCart") : t("action.addToCart")}
          </button>
          <Link to={`/listings/${listing.id}`} className="btn btn-ghost btn-sm">
            {t("action.view")}
          </Link>
        </div>
      </div>
    </TiltCard>
  );
}

export function CategoryCard({
  category,
  booksCount,
}: {
  category: Category;
  booksCount?: number;
}) {
  const { locale, t } = useI18n();
  const seed = hashString(category.slug || category.name);
  return (
    <Link
      to={`/catalog?category=${category.id}`}
      className={`category-card category-tone-${seed % 5}`}
    >
      <span className="category-glyph" aria-hidden="true">
        {category.name.slice(0, 1)}
      </span>
      <div>
        <strong>{category.name}</strong>
        <span>
          {booksCount !== undefined
            ? `${new Intl.NumberFormat(locale).format(booksCount)} ${t("search.books")}`
            : t("nav.catalog")}
        </span>
      </div>
      <ArrowUpRight size={16} />
    </Link>
  );
}

export function EditionRow({
  edition,
  offers,
}: {
  edition: BookEdition;
  offers?: Listing[];
}) {
  const { t, locale } = useI18n();
  const cheapest = offers?.reduce<Listing | null>(
    (best, offer) =>
      offer.status === "ACTIVE" && (!best || offer.price_rial < best.price_rial) ? offer : best,
    null,
  );
  return (
    <div className="edition-row">
      <div className="edition-main">
        <div className="edition-number">
          <span>{t("common.edition")}</span>
          <strong>{edition.edition_number}</strong>
        </div>
        <div className="edition-info">
          <strong>{edition.publisher || t("state.none")}</strong>
          <span>
            {edition.print_year ?? t("state.none")} · {edition.language} ·{" "}
            {edition.page_count ? `${edition.page_count} ${t("common.pages")}` : t("state.none")}
          </span>
          <span className="mono small">
            {t("common.isbn")}: {edition.isbn || t("state.none")}
          </span>
        </div>
      </div>
      <div className="edition-offers">
        {offers && offers.length > 0 ? (
          <>
            <span className="offer-count">
              {new Intl.NumberFormat(locale).format(offers.length)} {t("search.listings")}
            </span>
            {cheapest && <Money rial={cheapest.price_rial} showToman />}
            <Link
              to={`/listings/${cheapest?.id ?? offers[0].id}`}
              className="btn btn-secondary btn-sm"
            >
              {t("action.view")}
            </Link>
          </>
        ) : (
          <Badge tone="muted">{t("common.unavailable")}</Badge>
        )}
      </div>
    </div>
  );
}

export function Shelf({
  children,
  itemClass = "",
}: {
  children: ReactNode;
  itemClass?: string;
}) {
  const { dir } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);

  const measure = useCallback(() => {
    const node = ref.current;
    if (!node) return;
    const width = node.clientWidth;
    const total = node.scrollWidth;
    setPages(Math.max(1, Math.ceil(total / Math.max(width, 1))));
    const position = Math.abs(node.scrollLeft) / Math.max(width, 1);
    setPage(Math.min(pages - 1, Math.round(position)));
  }, [pages]);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    node.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", measure);
    };
  }, [measure]);

  const scrollToPage = (next: number) => {
    const node = ref.current;
    if (!node) return;
    const direction = dir === "rtl" ? -1 : 1;
    node.scrollTo({ left: direction * next * node.clientWidth, behavior: "smooth" });
  };

  return (
    <div className="shelf">
      <div className="shelf-scroll" ref={ref}>
        <div className={`shelf-track ${itemClass}`}>{children}</div>
      </div>
      {pages > 1 && (
        <div className="shelf-pager">
          <button
            type="button"
            className="icon-btn"
            onClick={() => scrollToPage(Math.max(0, page - 1))}
            disabled={page <= 0}
            aria-label="Previous"
          >
            {dir === "rtl" ? "›" : "‹"}
          </button>
          <span>
            {page + 1} / {pages}
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => scrollToPage(Math.min(pages - 1, page + 1))}
            disabled={page >= pages - 1}
            aria-label="Next"
          >
            {dir === "rtl" ? "‹" : "›"}
          </button>
        </div>
      )}
    </div>
  );
}

export function PromoCard({
  eyebrow,
  title,
  body,
  to,
  cta,
  image,
  tone = "blue",
}: {
  eyebrow: string;
  title: string;
  body: string;
  to: string;
  cta: string;
  image?: string;
  tone?: "blue" | "green";
}) {
  return (
    <Link to={to} className={`promo-card promo-${tone}`}>
      {image && <img src={image} alt="" loading="lazy" className="promo-image" />}
      <div className="promo-body">
        <span className="eyebrow">
          <Sparkles size={13} /> {eyebrow}
        </span>
        <h3>{title}</h3>
        <p>{body}</p>
        <span className="promo-cta">
          {cta} <ArrowUpRight size={15} />
        </span>
      </div>
    </Link>
  );
}

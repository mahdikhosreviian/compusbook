import { useState } from "react";
import { Link } from "react-router-dom";
import type { Book, Listing, ListingCondition } from "../../api/types";
import { useI18n } from "../../i18n/I18nContext";
import { useWishlist } from "../../context/WishlistContext";
import { useToast } from "../../context/ToastContext";
import { BookCover } from "./BookCover";
import { PriceDisplay, Badge, AvailabilityBadge } from "../ui/Badge";
import { IconHeart } from "../Icons";
import { cx } from "../../lib/cx";

export function conditionKey(condition: ListingCondition): string {
  switch (condition) {
    case "NEW":
      return "listing.conditionNew";
    case "LIKE_NEW":
      return "listing.conditionLikeNew";
    case "GOOD":
      return "listing.conditionGood";
    case "FAIR":
      return "listing.conditionFair";
    case "POOR":
      return "listing.conditionPoor";
  }
}

export function BookCard({
  book,
  categoryName,
  listingCount,
  minPrice,
}: {
  book: Book;
  categoryName?: string | null;
  listingCount?: number;
  minPrice?: number;
}) {
  const { t, formatNumber } = useI18n();
  const wishlist = useWishlist();
  const { showToast } = useToast();
  const saved = wishlist.isBookSaved(book.id);
  const count = listingCount ?? 0;

  return (
    <article className="book-card">
      <Link
        to={`/books/${book.id}`}
        className="book-card__cover-wrap"
        aria-label={book.title}
      >
        <BookCover
          title={book.title}
          author={book.author}
          className="book-card__cover"
        />
        <span className="book-card__badges">
          {count > 0 ? (
            <AvailabilityBadge count={count} />
          ) : (
            <Badge tone="danger">{t("availability.unavailable")}</Badge>
          )}
        </span>
      </Link>
      <button
        type="button"
        className={cx("book-card__fav", saved && "is-saved")}
        aria-pressed={saved}
        aria-label={saved ? t("wishlist.remove") : t("wishlist.add")}
        onClick={() => {
          const nowSaved = wishlist.toggleBook(book.id);
          showToast({
            message: nowSaved ? t("wishlist.added") : t("wishlist.removed"),
            type: "success",
            duration: 2600,
          });
        }}
      >
        <IconHeart size={17} />
      </button>
      <div className="book-card__body">
        {categoryName ? (
          <span className="book-card__category">{categoryName}</span>
        ) : null}
        <h3 className="book-card__title">
          <Link to={`/books/${book.id}`}>{book.title}</Link>
        </h3>
        <p className="book-card__author">{book.author}</p>
        <div className="book-card__foot">
          {minPrice !== undefined ? (
            <PriceDisplay rial={minPrice} from size="sm" />
          ) : (
            <span className="book-card__meta">{t("book.noActiveListings")}</span>
          )}
          {count > 0 ? (
            <span className="book-card__meta">
              {t("availability.copies", { count: formatNumber(count) })}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export function ListingCard({ listing }: { listing: Listing }) {
  const { t, formatDate } = useI18n();
  const wishlist = useWishlist();
  const { showToast } = useToast();
  const saved = wishlist.isListingSaved(listing.id);
  const [burstKey, setBurstKey] = useState(0);
  const image =
    listing.images.find((entry) => entry.is_primary)?.image ??
    listing.images[0]?.image ??
    null;
  const edition = listing.book_edition;
  const editionBits = [
    edition.publisher || null,
    edition.print_year ? String(edition.print_year) : null,
    edition.edition_number ? `#${edition.edition_number}` : null,
  ].filter(Boolean);

  return (
    <article className="listing-card">
      <Link to={`/listings/${listing.id}`} className="listing-card__media">
        {image ? (
          <img src={image} alt={listing.book_title} loading="lazy" />
        ) : (
          <BookCover title={listing.book_title} author={listing.author} />
        )}
        <span className="listing-card__badges">
          <Badge tone="dark">{t(conditionKey(listing.condition))}</Badge>
          <AvailabilityBadge status={listing.status} />
        </span>
      </Link>
      <button
        type="button"
        className={cx("listing-card__fav", saved && "is-saved")}
        aria-pressed={saved}
        aria-label={saved ? t("wishlist.remove") : t("wishlist.add")}
        onClick={() => {
          const nowSaved = wishlist.toggleListing(listing.id);
          setBurstKey((current) => current + 1);
          showToast({
            message: nowSaved ? t("wishlist.added") : t("wishlist.removed"),
            type: "success",
            duration: 2600,
          });
        }}
      >
        <IconHeart size={17} />
        {burstKey > 0 ? (
          <span key={burstKey} className="heart-burst" aria-hidden="true">
            {Array.from({ length: 7 }, (_, index) => (
              <span key={index} />
            ))}
          </span>
        ) : null}
      </button>
      <div className="listing-card__body">
        <h3 className="listing-card__title">
          <Link to={`/listings/${listing.id}`}>{listing.book_title}</Link>
        </h3>
        <p className="book-card__author">{listing.author}</p>
        {editionBits.length > 0 ? (
          <div className="listing-card__meta">
            <span>{editionBits.join(" · ")}</span>
          </div>
        ) : null}
        <div className="listing-card__meta">
          <span>{listing.seller.display_name}</span>
          <span aria-hidden="true">·</span>
          <span>{formatDate(listing.published_at ?? listing.created_at)}</span>
        </div>
        <div className="listing-card__foot">
          <PriceDisplay rial={listing.price_rial} size="sm" />
          <span className="condition-pill">
            {listing.seller.is_verified_student
              ? t("listing.sellerVerified")
              : t("listing.sellerUnverified")}
          </span>
        </div>
      </div>
    </article>
  );
}

export function Shelf({
  title,
  hint,
  action,
  children,
  light = false,
}: {
  title: string;
  hint?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  light?: boolean;
}) {
  return (
    <section className="shelf">
      <div className="shelf__head">
        <div>
          <h2 className={light ? "text-light" : undefined}>{title}</h2>
          {hint ? <p>{hint}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

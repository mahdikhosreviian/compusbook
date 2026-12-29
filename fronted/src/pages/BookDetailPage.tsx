import { useMemo } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { catalogApi } from "../api/endpoints";
import type { BookEdition, Listing } from "../api/types";
import { useApiResource } from "../hooks/useApiResource";
import { useCatalogIndex } from "../hooks/useCatalogIndex";
import { usePageMeta } from "../hooks/useUtilities";
import { useI18n } from "../i18n/I18nContext";
import { useCart } from "../context/CartContext";
import { useWishlist } from "../context/WishlistContext";
import { useToast } from "../context/ToastContext";
import { BookCover } from "../components/catalog/BookCover";
import { conditionKey } from "../components/catalog/Cards";
import { AvailabilityBadge, Badge, PriceDisplay, StudentVerifiedBadge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { EmptyState, ErrorState, InlineNotice, PageLoader } from "../components/ui/States";
import {
  IconArrowLeft,
  IconBook,
  IconCart,
  IconHeart,
  IconPackage,
  IconShield,
} from "../components/Icons";

export default function BookDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, formatNumber, formatDate } = useI18n();
  const navigate = useNavigate();
  const cart = useCart();
  const wishlist = useWishlist();
  const { showToast } = useToast();
  const index = useCatalogIndex();
  const resource = useApiResource(() => catalogApi.book(id ?? ""), [id], Boolean(id));
  usePageMeta(resource.data?.title ?? t("book.breadcrumb"));

  const book = resource.data;
  const listings = useMemo(
    () =>
      (index.listingsByBook.get(book?.id ?? -1) ?? []).filter(
        (listing) => listing.status === "ACTIVE",
      ),
    [book?.id, index.listingsByBook],
  );

  const minPrice = listings.length
    ? Math.min(...listings.map((listing) => listing.price_rial))
    : undefined;
  const saved = book ? wishlist.isBookSaved(book.id) : false;

  if (resource.loading) return <div className="container page"><PageLoader /></div>;
  if (resource.error) {
    return (
      <div className="container page">
        <ErrorState error={resource.error} onRetry={resource.reload} />
      </div>
    );
  }
  if (!book) {
    return (
      <div className="container page">
        <EmptyState
          title={t("book.missing")}
          text={t("book.missingHint")}
          action={<Link className="btn btn--secondary btn--sm" to="/search">{t("search.allBooks")}</Link>}
        />
      </div>
    );
  }

  const categoryName =
    book.category_name ?? index.categoryById.get(book.category ?? -1)?.name ?? null;

  const addToCart = (listing: Listing) => {
    if (listing.status !== "ACTIVE") return;
    cart.add(listing);
    showToast({ message: t("cart.localNote"), type: "success", duration: 3000 });
  };

  const buyNow = (listing: Listing) => {
    if (listing.status !== "ACTIVE") return;
    cart.add(listing);
    navigate("/checkout");
  };

  return (
    <div className="container page">
      <nav className="row small muted mb-2" aria-label={t("book.breadcrumb")}>
        <Link to="/">{t("common.home")}</Link>
        <span aria-hidden="true">/</span>
        <Link to="/search">{t("search.allBooks")}</Link>
        {categoryName ? (
          <>
            <span aria-hidden="true">/</span>
            <Link to={`/search?category=${book.category ?? ""}`}>{categoryName}</Link>
          </>
        ) : null}
      </nav>

      <div className="detail-hero">
        <div className="detail-cover-col">
          <div className="detail-cover">
            <BookCover title={book.title} author={book.author} size="lg" />
            <div className="detail-cover-actions">
              <Button
                variant={saved ? "danger" : "secondary"}
                size="sm"
                iconStart={<IconHeart size={16} />}
                onClick={() => {
                  const next = wishlist.toggleBook(book.id);
                  showToast({
                    message: next ? t("wishlist.added") : t("wishlist.removed"),
                    type: "success",
                    duration: 2500,
                  });
                }}
              >
                {saved ? t("wishlist.remove") : t("common.wishlist")}
              </Button>
              <Link className="btn btn--ghost btn--sm" to="/requests">
                <IconPackage size={16} /> {t("book.requestSourcing")}
              </Link>
            </div>
          </div>
        </div>

        <div className="detail-info">
          <span className="eyebrow">{categoryName ?? t("book.breadcrumb")}</span>
          <h1>{book.title}</h1>
          <p className="detail-author">
            {t("book.by", { author: book.author })}
          </p>
          <div className="detail-badges">
            <AvailabilityBadge count={listings.length} />
            {book.language ? <Badge tone="ice">{book.language === "fa" ? t("edition.langFa") : book.language === "en" ? t("edition.langEn") : book.language}</Badge> : null}
            {book.isbn ? <Badge tone="neutral">ISBN {book.isbn}</Badge> : null}
            <Badge tone="muted">{t("book.placeholderCover")}</Badge>
          </div>

          {minPrice !== undefined ? (
            <div className="row mt-2">
              <PriceDisplay rial={minPrice} from size="lg" />
              <span className="small muted">
                {t("availability.copies", { count: formatNumber(listings.length) })}
              </span>
            </div>
          ) : null}

          <p className="detail-desc">
            {book.description || t("book.noDescription")}
          </p>

          <dl className="detail-meta-grid">
            <div className="detail-meta">
              <dt>{t("book.category")}</dt>
              <dd>{categoryName ?? t("common.notAvailable")}</dd>
            </div>
            <div className="detail-meta">
              <dt>{t("book.language")}</dt>
              <dd>
                {book.language
                  ? book.language === "fa"
                    ? t("edition.langFa")
                    : book.language === "en"
                      ? t("edition.langEn")
                      : book.language
                  : t("common.notAvailable")}
              </dd>
            </div>
            <div className="detail-meta">
              <dt>{t("book.editions")}</dt>
              <dd>{formatNumber(book.editions?.length ?? 0)}</dd>
            </div>
            <div className="detail-meta">
              <dt>{t("book.activeListingsLabel")}</dt>
              <dd>{formatNumber(listings.length)}</dd>
            </div>
          </dl>

          {listings.length === 0 ? (
            <InlineNotice
              tone="warning"
              title={t("book.noActiveListings")}
              className="detail-note"
              action={
                <Link className="btn btn--secondary btn--sm" to="/requests">
                  {t("book.requestSourcing")}
                </Link>
              }
            >
              {t("book.noActiveListingsHint")}
            </InlineNotice>
          ) : null}

          <div className="detail-section">
            <div className="detail-section__head">
              <h2>{t("book.sellers")}</h2>
              <span className="small muted">{t("book.sellersHint")}</span>
            </div>
            {listings.length === 0 ? (
              <EmptyState compact title={t("book.noActiveListings")} text={t("book.noActiveListingsHint")} />
            ) : (
              <div className="seller-list">
                {listings.map((listing) => (
                  <div className="seller-row" key={listing.id}>
                    <span className="seller-row__avatar" aria-hidden="true">
                      {listing.seller.display_name.slice(0, 1)}
                    </span>
                    <div className="seller-row__body">
                      <span className="seller-row__name">{listing.seller.display_name}</span>
                      <span className="seller-row__meta">
                        {t(conditionKey(listing.condition))} · {t("listing.seller")} ·{" "}
                        {formatDate(listing.published_at ?? listing.created_at)}
                      </span>
                      <div className="row mt-1">
                        <StudentVerifiedBadge verified={listing.seller.is_verified_student} />
                        <Link className="link-arrow" to={`/listings/${listing.id}`}>
                          {t("listing.viewBook")} <IconArrowLeft size={12} />
                        </Link>
                      </div>
                    </div>
                    <div className="seller-row__side">
                      <PriceDisplay rial={listing.price_rial} size="md" />
                      <Button
                        size="sm"
                        variant="secondary"
                        iconStart={<IconCart size={15} />}
                        onClick={() => addToCart(listing)}
                      >
                        {t("listing.addToCart")}
                      </Button>
                      <Button size="sm" onClick={() => buyNow(listing)}>
                        {t("listing.buyNow")}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="detail-section">
            <div className="detail-section__head">
              <h2>{t("book.editions")}</h2>
              <span className="small muted">{t("book.editionsHint")}</span>
            </div>
            {book.editions.length === 0 ? (
              <EmptyState compact title={t("book.editions")} text={t("common.notAvailable")} />
            ) : (
              <div className="edition-list">
                {book.editions.map((edition) => (
                  <EditionRow
                    key={edition.id}
                    edition={edition}
                    activeCount={index.listingsByEdition.get(edition.id)?.filter((l) => l.status === "ACTIVE").length ?? 0}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function EditionRow({ edition, activeCount }: { edition: BookEdition; activeCount: number }) {
  const { t, formatNumber } = useI18n();
  return (
    <Link className="edition-row" to={`/editions/${edition.id}`}>
      <span className="field-card__icon" aria-hidden="true">
        <IconBook size={18} />
      </span>
      <span className="edition-row__main">
        <span className="edition-row__title">
          {edition.publisher || t("edition.unknownPublisher")}
          {edition.edition_number ? ` · ${t("book.editionNumber")} ${edition.edition_number}` : ""}
        </span>
        <span className="edition-row__meta">
          <span>{edition.print_year ?? t("edition.unknownYear")}</span>
          <span>{edition.language === "fa" ? t("edition.langFa") : edition.language === "en" ? t("edition.langEn") : edition.language}</span>
          {edition.page_count ? <span>{formatNumber(edition.page_count)} {t("book.pages")}</span> : null}
          {edition.isbn ? <span>ISBN {edition.isbn}</span> : null}
        </span>
      </span>
      <span className="edition-row__side">
        {activeCount > 0 ? (
          <Badge tone="emerald">{t("availability.copies", { count: formatNumber(activeCount) })}</Badge>
        ) : (
          <Badge tone="muted">{t("edition.noCopies")}</Badge>
        )}
        <IconShield size={16} className="muted" />
      </span>
    </Link>
  );
}

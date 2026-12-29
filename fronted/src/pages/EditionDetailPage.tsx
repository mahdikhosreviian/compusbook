import { useMemo } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { catalogApi } from "../api/endpoints";
import type { Listing } from "../api/types";
import { useApiResource } from "../hooks/useApiResource";
import { useCatalogIndex } from "../hooks/useCatalogIndex";
import { usePageMeta } from "../hooks/useUtilities";
import { useI18n } from "../i18n/I18nContext";
import { useCart } from "../context/CartContext";
import { useToast } from "../context/ToastContext";
import { BookCover } from "../components/catalog/BookCover";
import { conditionKey } from "../components/catalog/Cards";
import { Badge, PriceDisplay, StudentVerifiedBadge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { EmptyState, ErrorState, InlineNotice, PageLoader } from "../components/ui/States";
import { IconArrowLeft, IconBook, IconCart, IconPackage } from "../components/Icons";

export default function EditionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, formatNumber, formatDate } = useI18n();
  const navigate = useNavigate();
  const cart = useCart();
  const { showToast } = useToast();
  const index = useCatalogIndex();
  const resource = useApiResource(() => catalogApi.edition(id ?? ""), [id], Boolean(id));
  usePageMeta(resource.data?.book_title ?? t("edition.titleFallback"));

  const edition = resource.data;
  const listings = useMemo(
    () =>
      (index.listingsByEdition.get(edition?.id ?? -1) ?? []).filter(
        (listing) => listing.status === "ACTIVE",
      ),
    [edition?.id, index.listingsByEdition],
  );

  if (resource.loading) return <div className="container page"><PageLoader /></div>;
  if (resource.error) return <div className="container page"><ErrorState error={resource.error} onRetry={resource.reload} /></div>;
  if (!edition) {
    return (
      <div className="container page">
        <EmptyState title={t("book.missing")} text={t("book.missingHint")} />
      </div>
    );
  }

  const add = (listing: Listing) => {
    cart.add(listing);
    showToast({ message: t("cart.localNote"), type: "success", duration: 3000 });
  };
  const buy = (listing: Listing) => {
    cart.add(listing);
    navigate("/checkout");
  };

  return (
    <div className="container page">
      <nav className="row small muted mb-2" aria-label={t("book.breadcrumb")}>
        <Link to="/">{t("common.home")}</Link>
        <span aria-hidden="true">/</span>
        <Link to={`/books/${edition.book}`}>{edition.book_title}</Link>
        <span aria-hidden="true">/</span>
        <span>{t("edition.title", { number: edition.edition_number || formatNumber(edition.id) })}</span>
      </nav>

      <div className="detail-hero">
        <div className="detail-cover-col">
          <div className="detail-cover">
            <BookCover title={edition.book_title} size="lg" />
            <div className="detail-cover-actions">
              <Link className="btn btn--secondary btn--sm" to={`/books/${edition.book}`}>
                <IconBook size={15} /> {t("book.title")}
              </Link>
            </div>
          </div>
        </div>

        <div className="detail-info">
          <span className="eyebrow">{t("edition.title", { number: edition.edition_number || formatNumber(edition.id) })}</span>
          <h1>{edition.book_title}</h1>
          <p className="detail-author">{edition.publisher || t("edition.unknownPublisher")}</p>
          <div className="detail-badges">
            <Badge tone="ice">{edition.edition_number || t("book.editionNumber")}</Badge>
            <Badge tone="neutral">{edition.print_year ?? t("edition.unknownYear")}</Badge>
            <Badge tone="emerald">
              {edition.language === "fa" ? t("edition.langFa") : edition.language === "en" ? t("edition.langEn") : edition.language}
            </Badge>
            {edition.is_active ? (
              <Badge tone="emerald" dot>{t("listing.statusActive")}</Badge>
            ) : (
              <Badge tone="muted">{t("common.unavailableShort")}</Badge>
            )}
          </div>

          <dl className="detail-meta-grid">
            <div className="detail-meta">
              <dt>{t("book.publisher")}</dt>
              <dd>{edition.publisher || t("common.notAvailable")}</dd>
            </div>
            <div className="detail-meta">
              <dt>{t("book.year")}</dt>
              <dd>{edition.print_year ?? t("common.notAvailable")}</dd>
            </div>
            <div className="detail-meta">
              <dt>{t("book.pages")}</dt>
              <dd>{edition.page_count ? formatNumber(edition.page_count) : t("common.notAvailable")}</dd>
            </div>
            <div className="detail-meta">
              <dt>{t("book.coverType")}</dt>
              <dd>{edition.cover_type || t("common.notAvailable")}</dd>
            </div>
            <div className="detail-meta">
              <dt>{t("book.isbn")}</dt>
              <dd dir="ltr">{edition.isbn || t("common.notAvailable")}</dd>
            </div>
            <div className="detail-meta">
              <dt>{t("book.activeListingsLabel")}</dt>
              <dd>{formatNumber(listings.length)}</dd>
            </div>
          </dl>

          {edition.isbn ? (
            <InlineNotice tone="info" className="detail-note">
              ISBN {edition.isbn} · {t("book.placeholderCover")}
            </InlineNotice>
          ) : null}

          {listings.length === 0 ? (
            <InlineNotice
              tone="warning"
              title={t("edition.noCopies")}
              className="detail-note"
              action={<Link className="btn btn--secondary btn--sm" to="/requests">{t("book.requestSourcing")}</Link>}
            >
              {t("book.noActiveListingsHint")}
            </InlineNotice>
          ) : null}

          <div className="detail-section">
            <div className="detail-section__head">
              <h2>{t("edition.copiesLabel")}</h2>
              <span className="small muted">{t("book.sellersHint")}</span>
            </div>
            {listings.length === 0 ? (
              <EmptyState compact title={t("edition.noCopies")} text={t("book.noActiveListingsHint")} />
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
                        {t(conditionKey(listing.condition))} · {formatDate(listing.published_at ?? listing.created_at)}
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
                      <Button size="sm" variant="secondary" iconStart={<IconCart size={15} />} onClick={() => add(listing)}>
                        {t("listing.addToCart")}
                      </Button>
                      <Button size="sm" onClick={() => buy(listing)}>{t("listing.buyNow")}</Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="detail-section">
            <p className="small muted">
              <IconPackage size={14} /> {t("book.editionsHint")}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

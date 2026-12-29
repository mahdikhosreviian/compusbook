import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { listingsApi } from "../api/endpoints";
import { useApiResource } from "../hooks/useApiResource";
import { useCatalogIndex } from "../hooks/useCatalogIndex";
import { usePageMeta } from "../hooks/useUtilities";
import { useI18n } from "../i18n/I18nContext";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useToast } from "../context/ToastContext";
import { BookCover } from "../components/catalog/BookCover";
import { conditionKey, ListingCard } from "../components/catalog/Cards";
import { AvailabilityBadge, Badge, PriceDisplay, StudentVerifiedBadge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Modal";
import { TextArea, SelectField } from "../components/ui/Field";
import { ErrorState, InlineNotice, PageLoader } from "../components/ui/States";
import { errorText } from "../lib/errors";
import {
  IconAlert,
  IconArrowLeft,
  IconCart,
  IconClock,
  IconFlag,
  IconPackage,
  IconShield,
} from "../components/Icons";
import type { Listing } from "../api/types";

type ReportReason = "WRONG_INFO" | "FRAUD" | "PROHIBITED" | "OTHER";

export default function ListingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, formatDate, formatNumber } = useI18n();
  const navigate = useNavigate();
  const cart = useCart();
  const { isAuthenticated, isVerified } = useAuth();
  const { showToast } = useToast();
  const index = useCatalogIndex();
  const resource = useApiResource(() => listingsApi.detail(id ?? ""), [id], Boolean(id));
  usePageMeta(resource.data?.book_title ?? t("listing.title"));

  const listing = resource.data;
  const [activeImage, setActiveImage] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>("WRONG_INFO");
  const [details, setDetails] = useState("");
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const related = useMemo(() => {
    if (!listing) return [];
    return (index.listingsByBook.get(listing.book_edition.book) ?? [])
      .filter((entry) => entry.id !== listing.id && entry.status === "ACTIVE")
      .slice(0, 3);
  }, [index.listingsByBook, listing]);

  if (resource.loading) return <div className="container page"><PageLoader /></div>;
  if (resource.error) {
    return (
      <div className="container page">
        <ErrorState error={resource.error} onRetry={resource.reload} />
      </div>
    );
  }
  if (!listing) {
    return (
      <div className="container page">
        <InlineNotice tone="danger" title={t("listing.missing")}>
          <Link to="/search">{t("search.allBooks")}</Link>
        </InlineNotice>
      </div>
    );
  }

  const images = listing.images.filter(Boolean);
  const active = images[activeImage] ?? images[0];
  const isActive = listing.status === "ACTIVE";

  const addToCart = (entry: Listing) => {
    cart.add(entry);
    showToast({
      message: t("cart.added", { title: entry.book_title }),
      type: "success",
      duration: 3200,
    });
  };

  const buyNow = (entry: Listing) => {
    if (!isActive) return;
    cart.add(entry);
    navigate("/checkout");
  };

  const submitReport = async () => {
    if (!isAuthenticated) {
      navigate(`/auth?next=${encodeURIComponent(`/listings/${listing.id}`)}`);
      return;
    }
    setReporting(true);
    setReportError(null);
    try {
      await listingsApi.report(listing.id, reason, details);
      showToast({ message: t("listing.reportSent"), type: "success" });
      setReportOpen(false);
      setDetails("");
    } catch (error) {
      setReportError(errorText(error, t));
    } finally {
      setReporting(false);
    }
  };

  return (
    <div className="container page">
      <nav className="row small muted mb-2" aria-label={t("book.breadcrumb")}>
        <Link to="/">{t("common.home")}</Link>
        <span aria-hidden="true">/</span>
        <Link to="/search?tab=listings">{t("home.newListings")}</Link>
        <span aria-hidden="true">/</span>
        <Link to={`/books/${listing.book_edition.book}`}>{listing.book_title}</Link>
      </nav>

      <div className="listing-detail">
        <div className="listing-detail__main">
          <div className="listing-gallery">
            <div className="listing-gallery__main">
              {active ? (
                <img src={active.image} alt={listing.book_title} />
              ) : (
                <BookCover title={listing.book_title} author={listing.author} />
              )}
              <span className="listing-card__badges">
                <Badge tone="dark">{t(conditionKey(listing.condition))}</Badge>
                <AvailabilityBadge status={listing.status} />
              </span>
            </div>
            {images.length > 1 ? (
              <div className="listing-gallery__thumbs">
                {images.map((image, position) => (
                  <button
                    key={image.id}
                    type="button"
                    className={`listing-gallery__thumb${position === activeImage ? " is-active" : ""}`}
                    onClick={() => setActiveImage(position)}
                    aria-label={`${t("listing.realPhoto")} ${position + 1}`}
                  >
                    <img src={image.image} alt="" />
                  </button>
                ))}
              </div>
            ) : null}
            {images.length === 0 ? (
              <InlineNotice tone="info">
                <strong>{t("listing.noPhoto")}</strong> — {t("listing.noPhotoHint")}
              </InlineNotice>
            ) : (
              <p className="small muted">
                {t("listing.realPhoto")} · {formatNumber(images.length)}
              </p>
            )}
          </div>

          <section className="detail-section">
            <h2>{t("listing.description")}</h2>
            <p className="detail-desc">{listing.description || t("book.noDescription")}</p>
          </section>

          <section className="detail-section">
            <h2>{t("listing.defects")}</h2>
            <p className="detail-desc">
              {listing.defects_description || t("listing.noDefects")}
            </p>
          </section>

          <section className="detail-section">
            <div className="detail-section__head">
              <h2>{t("book.details")}</h2>
            </div>
            <dl className="detail-meta-grid">
              <div className="detail-meta">
                <dt>{t("listing.condition")}</dt>
                <dd>{t(conditionKey(listing.condition))}</dd>
              </div>
              <div className="detail-meta">
                <dt>{t("book.publisher")}</dt>
                <dd>{listing.book_edition.publisher || t("edition.unknownPublisher")}</dd>
              </div>
              <div className="detail-meta">
                <dt>{t("book.year")}</dt>
                <dd>{listing.book_edition.print_year ?? t("common.notAvailable")}</dd>
              </div>
              <div className="detail-meta">
                <dt>{t("book.editionNumber")}</dt>
                <dd>{listing.book_edition.edition_number || t("common.notAvailable")}</dd>
              </div>
              <div className="detail-meta">
                <dt>{t("listing.publishedAt")}</dt>
                <dd>{formatDate(listing.published_at ?? listing.created_at)}</dd>
              </div>
              <div className="detail-meta">
                <dt>{t("common.id")}</dt>
                <dd className="code">#{listing.id}</dd>
              </div>
            </dl>
          </section>

          {related.length > 0 ? (
            <section className="detail-section">
              <div className="detail-section__head">
                <h2>{t("book.sellers")}</h2>
                <Link className="link-arrow" to={`/books/${listing.book_edition.book}`}>
                  {t("book.title")} <IconArrowLeft size={12} />
                </Link>
              </div>
              <div className="listing-grid">
                {related.map((entry) => (
                  <ListingCard key={entry.id} listing={entry} />
                ))}
              </div>
            </section>
          ) : null}
        </div>

        <aside className="buy-panel">
          <div>
            <span className="eyebrow">{t("listing.title")}</span>
            <h1 style={{ margin: "4px 0 0", fontSize: 24, lineHeight: 1.5, color: "var(--ice-950)" }}>
              {listing.book_title}
            </h1>
            <p className="muted small" style={{ margin: "4px 0 0" }}>{listing.author}</p>
          </div>

          <div className="buy-panel__price">
            <PriceDisplay rial={listing.price_rial} size="lg" />
            <AvailabilityBadge status={listing.status} />
          </div>

          {!isActive ? (
            <InlineNotice tone="warning">
              {listing.status === "RESERVED" ? t("listing.reserved") : t("listing.unavailable")}
            </InlineNotice>
          ) : null}

          <div className="buy-panel__actions">
            <Button
              size="lg"
              fullWidth
              disabled={!isActive}
              iconStart={<IconCart size={17} />}
              onClick={() => addToCart(listing)}
            >
              {t("listing.addToCart")}
            </Button>
            <Button
              size="lg"
              variant="secondary"
              fullWidth
              disabled={!isActive}
              onClick={() => buyNow(listing)}
            >
              {t("listing.buyNow")}
            </Button>
          </div>

          <div className="seller-box">
            <span className="small muted">{t("listing.seller")}</span>
            <div className="seller-box__head">
              <span className="seller-row__avatar" aria-hidden="true">
                {listing.seller.display_name.slice(0, 1)}
              </span>
              <div className="seller-row__body">
                <span className="seller-row__name">{listing.seller.display_name}</span>
                <StudentVerifiedBadge verified={listing.seller.is_verified_student} />
              </div>
            </div>
            <span className="small muted">
              <IconShield size={13} /> {t("listing.sellerVerified")}
            </span>
          </div>

          <div className="buy-panel__meta">
            <div>
              <span>{t("listing.condition")}</span>
              <strong>{t(conditionKey(listing.condition))}</strong>
            </div>
            <div>
              <span>{t("book.publisher")}</span>
              <strong>{listing.book_edition.publisher || t("edition.unknownPublisher")}</strong>
            </div>
            <div>
              <span>{t("listing.publishedAt")}</span>
              <strong>{formatDate(listing.published_at ?? listing.created_at)}</strong>
            </div>
            <div>
              <span>{t("orders.deliveryInPerson")}</span>
              <strong>{t("checkout.inPerson")}</strong>
            </div>
          </div>

          {isAuthenticated && !isVerified ? (
            <InlineNotice
              tone="warning"
              title={t("checkout.verifyRequired")}
              action={
                <Link className="btn btn--secondary btn--sm" to="/verification">
                  {t("checkout.goVerification")}
                </Link>
              }
            >
              {t("checkout.verifyRequiredHint")}
            </InlineNotice>
          ) : null}

          <button
            type="button"
            className="link-arrow"
            onClick={() => setReportOpen(true)}
            style={{ background: "transparent", border: 0, padding: 0 }}
          >
            <IconFlag size={13} /> {t("listing.report")}
          </button>

          <p className="summary-note">
            <IconClock size={12} /> {t("listing.sellerVerified")} · {t("common.deviceOnly")}
          </p>
          <p className="summary-note">
            <IconPackage size={12} /> {t("checkout.inPersonNote")}
          </p>
        </aside>
      </div>

      <Modal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title={t("listing.reportTitle")}
        description={t("listing.reportDetails")}
        footer={
          <>
            <Button variant="ghost" onClick={() => setReportOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button loading={reporting} onClick={() => void submitReport()}>
              {t("listing.report")}
            </Button>
          </>
        }
      >
        <div className="stack">
          <SelectField
            label={t("listing.reportReason")}
            value={reason}
            onChange={(event) => setReason(event.target.value as ReportReason)}
          >
            <option value="WRONG_INFO">{t("listing.reasonWrongInfo")}</option>
            <option value="FRAUD">{t("listing.reasonFraud")}</option>
            <option value="PROHIBITED">{t("listing.reasonProhibited")}</option>
            <option value="OTHER">{t("listing.reasonOther")}</option>
          </SelectField>
          <TextArea
            label={t("listing.reportDetails")}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            maxLength={2000}
          />
          {reportError ? (
            <InlineNotice tone="danger" icon={<IconAlert size={18} />}>
              {reportError}
            </InlineNotice>
          ) : null}
          {!isAuthenticated ? (
            <InlineNotice tone="info">{t("checkout.authRequiredHint")}</InlineNotice>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}

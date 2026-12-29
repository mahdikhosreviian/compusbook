import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  BookMarked,
  CalendarDays,
  CheckCircle2,
  Flag,
  ImageOff,
  Layers3,
  MailWarning,
  PackageSearch,
  ShieldCheck,
  ShoppingBag,
  Store,
  UserRoundCheck,
} from "lucide-react";
import { ApiError } from "../api/client";
import { catalogApi, listingsApi, ordersApi } from "../api/endpoints";
import type { Listing } from "../api/types";
import { useAuth } from "../lib/auth";
import { useCart } from "../lib/cart";
import { useI18n } from "../lib/i18n";
import { useToast } from "../lib/toast";
import { useAsync, useDocumentTitle } from "../lib/useAsync";
import {
  formatCondition,
  formatDate,
  formatListingStatus,
  formatMoney,
  formatNumber,
} from "../lib/format";
import {
  Badge,
  Button,
  ConditionBadge,
  DataRow,
  EmptyState,
  ErrorState,
  InlineNote,
  ListingStatusBadge,
  LoadingState,
  Modal,
  Money,
  SectionHeading,
  SelectField,
  TextAreaField,
} from "../components/ui";
import { BookCard, CatalogCover, ListingCard } from "../components/cards";

export function BookDetailPage() {
  const { id } = useParams();
  const { t, lang, locale } = useI18n();
  const numericId = Number(id);
  const valid = Number.isInteger(numericId) && numericId > 0;

  const copy = {
    fa: {
      back: "بازگشت به کاتالوگ",
      editions: "نسخه‌ها و فروشندگان",
      editionsBody: "هر نسخه جداگانه است. همهٔ آگهی‌های فعال همان نسخه در همین بخش نمایش داده می‌شوند.",
      noEditions: "برای این کتاب نسخه‌ای ثبت نشده است",
      noOffers: "آگهی فعالی برای این نسخه نیست",
      request: "درخواست تأمین",
      coverNote: "API فیلد تصویر جلد ندارد؛ این طرح از دادهٔ واقعی کتاب ساخته شده است.",
      lowest: "کمترین قیمت فعال",
      activeOffers: "آگهی قابل خرید",
      about: "دربارهٔ کتاب",
      details: "شناسنامه",
      related: "از همین قفسه",
      notFound: "کتاب پیدا نشد",
      sellerOffers: "آگهی‌های همین نسخه",
      openListing: "مشاهدهٔ آگهی",
      add: "افزودن به سبد",
      addToCart: "افزودن به سبد",
      sourceTitle: "نسخهٔ مورد نظر موجود نیست؟",
      sourceBody: "درخواست تأمین ثبت کنید تا مسیر تأمین بررسی شود. این مسیر با آگهی دانشجویی جدا است.",
      descriptionEmpty: "توضیحی برای این کتاب ثبت نشده است.",
      author: "نویسنده",
      language: "زبان",
      isbn: "شابک",
      category: "دسته",
      editionCount: "نسخه",
      offerCount: "آگهی",
      fromPrice: "از",
    },
    en: {
      back: "Back to catalog",
      editions: "Editions and sellers",
      editionsBody: "Each edition is separate. Every active listing for that exact edition is shown below.",
      noEditions: "No edition has been recorded for this book",
      noOffers: "No active listing for this edition",
      request: "Request sourcing",
      coverNote: "The API has no cover image field; this design is generated from real book metadata.",
      lowest: "Lowest active price",
      activeOffers: "purchasable listings",
      about: "About this book",
      details: "Bibliographic record",
      related: "From the same shelf",
      notFound: "Book not found",
      sellerOffers: "Listings for this edition",
      openListing: "View listing",
      add: "Add to selection",
      addToCart: "Add to selection",
      sourceTitle: "Not the edition you need?",
      sourceBody: "File a sourcing request so the supply path can be reviewed. This is separate from student listings.",
      descriptionEmpty: "No description has been recorded for this book.",
      author: "Author",
      language: "Language",
      isbn: "ISBN",
      category: "Category",
      editionCount: "editions",
      offerCount: "listings",
      fromPrice: "from",
    },
  }[lang];

  const bookState = useAsync(
    async () => {
      if (!valid) {
        throw new ApiError("Book not found.", { status: 404, code: "not_found" });
      }
      return catalogApi.book(numericId);
    },
    [numericId, valid],
  );

  const offersState = useAsync(
    async () => {
      if (!valid) return null;
      return listingsApi.list({ book_edition__book: numericId, page_size: 100 });
    },
    [numericId, valid],
  );

  const relatedState = useAsync(
    async () => {
      const category = bookState.data?.category;
      if (!category) return null;
      return catalogApi.books({ category, page_size: 8 });
    },
    [bookState.data?.category],
  );

  useDocumentTitle(bookState.data?.title ?? copy.notFound);

  if (bookState.loading) {
    return (
      <div className="route-view container">
        <LoadingState rows={6} />
      </div>
    );
  }

  if (bookState.error || !bookState.data) {
    return (
      <div className="route-view container">
        <ErrorState error={bookState.error} onRetry={bookState.reload} />
      </div>
    );
  }

  const book = bookState.data;
  const offers = offersState.data?.results ?? [];
  const purchasable = offers.filter((offer) => offer.status === "ACTIVE");
  const lowest = purchasable.reduce<number | null>(
    (best, offer) => (best === null || offer.price_rial < best ? offer.price_rial : best),
    null,
  );
  const related = (relatedState.data?.results ?? []).filter((entry) => entry.id !== book.id).slice(0, 4);
  const languageLabel =
    book.language === "fa" ? (lang === "fa" ? "فارسی" : "Persian") : book.language === "en" ? "English" : book.language;

  return (
    <div className="route-view container book-detail-page">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/catalog">{t("nav.catalog")}</Link>
        <span>/</span>
        <Link to={`/catalog?category=${book.category ?? ""}`}>
          {book.category_name || copy.category}
        </Link>
        <span>/</span>
        <span>{book.title}</span>
      </nav>

      <div className="book-hero">
        <div className="book-hero-cover">
          <CatalogCover
            title={book.title}
            author={book.author}
            editionLabel={book.editions[0]?.edition_number}
            publisher={book.editions[0]?.publisher}
            seed={book.id}
            className="book-cover-large"
          />
          <p className="cover-caption">
            <ImageOff size={13} /> {copy.coverNote}
          </p>
        </div>
        <div className="book-hero-copy">
          <span className="eyebrow">
            <BookMarked size={14} /> {book.category_name || copy.category}
          </span>
          <h1>{book.title}</h1>
          <p className="book-hero-author">{book.author}</p>
          <p className="book-hero-description">
            {book.description || copy.descriptionEmpty}
          </p>
          <div className="book-quick-facts">
            <div>
              <span>{copy.language}</span>
              <strong>{languageLabel}</strong>
            </div>
            <div>
              <span>{copy.isbn}</span>
              <strong className="mono">{book.isbn || t("state.none")}</strong>
            </div>
            <div>
              <span>{copy.editionCount}</span>
              <strong>{formatNumber(book.editions.length, locale)}</strong>
            </div>
            <div>
              <span>{copy.activeOffers}</span>
              <strong>{formatNumber(purchasable.length, locale)}</strong>
            </div>
          </div>
          <div className="book-hero-actions">
            {lowest !== null ? (
              <div className="book-lowest">
                <span>{copy.lowest}</span>
                <Money rial={lowest} showToman />
              </div>
            ) : (
              <Badge tone="muted">{t("common.unavailable")}</Badge>
            )}
            <Link to="/account/book-requests" className="btn btn-secondary">
              <PackageSearch size={16} /> {copy.request}
            </Link>
          </div>
          {offersState.error && (
            <InlineNote tone="warn">{t("state.partial")}: {offersState.error.message}</InlineNote>
          )}
        </div>
      </div>

      <section className="book-editions-section">
        <SectionHeading
          eyebrow={`${formatNumber(book.editions.length, locale)} ${copy.editionCount}`}
          title={copy.editions}
          description={copy.editionsBody}
        />
        {offersState.loading ? (
          <LoadingState rows={4} />
        ) : book.editions.length === 0 ? (
          <EmptyState title={copy.noEditions} icon={<Layers3 size={22} />} />
        ) : (
          <div className="edition-stack">
            {book.editions.map((edition) => {
              const editionOffers = offers.filter(
                (offer) => offer.book_edition.id === edition.id,
              );
              const active = editionOffers.filter((offer) => offer.status === "ACTIVE");
              return (
                <article className="edition-panel" key={edition.id}>
                  <header className="edition-panel-head">
                    <div className="edition-badge">
                      <span>{t("common.edition")}</span>
                      <strong>{edition.edition_number}</strong>
                    </div>
                    <div className="edition-panel-meta">
                      <h3>{edition.publisher || t("state.none")}</h3>
                      <p>
                        {edition.print_year ?? t("state.none")} · {edition.language} ·{" "}
                        {edition.page_count
                          ? `${formatNumber(edition.page_count, locale)} ${t("common.pages")}`
                          : t("state.none")}
                        {edition.cover_type ? ` · ${edition.cover_type}` : ""}
                      </p>
                      <span className="mono small">
                        {t("common.isbn")}: {edition.isbn || t("state.none")}
                      </span>
                    </div>
                    <Badge tone={active.length > 0 ? "success" : "muted"}>
                      {formatNumber(active.length, locale)} {copy.offerCount}
                    </Badge>
                  </header>

                  {editionOffers.length === 0 ? (
                    <div className="edition-empty">
                      <p>{copy.noOffers}</p>
                      <Link to="/account/book-requests" className="text-link">
                        {copy.request} <ArrowUpRight size={14} />
                      </Link>
                    </div>
                  ) : (
                    <div className="offer-list">
                      {editionOffers.map((offer) => (
                        <OfferRow key={offer.id} offer={offer} />
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {offersState.error && (
        <InlineNote tone="warn" title={t("state.partial")}>
          {offersState.error.message}
        </InlineNote>
      )}

      <section className="book-lower">
        <div className="book-about-card">
          <span className="eyebrow">
            <BookMarked size={14} /> {copy.about}
          </span>
          <h2>{book.title}</h2>
          <p>{book.description || copy.descriptionEmpty}</p>
          <div className="book-record">
            <DataRow label={copy.author}>{book.author}</DataRow>
            <DataRow label={copy.category}>{book.category_name || t("state.none")}</DataRow>
            <DataRow label={copy.language}>{languageLabel}</DataRow>
            <DataRow label={copy.isbn}>{book.isbn || t("state.none")}</DataRow>
          </div>
        </div>

        <div className="book-source-card">
          <span className="source-orbit" aria-hidden="true" />
          <Badge tone="accent">
            <PackageSearch size={12} /> {copy.request}
          </Badge>
          <h2>{copy.sourceTitle}</h2>
          <p>{copy.sourceBody}</p>
          <Link to="/account/book-requests" className="btn btn-secondary">
            {copy.request} <ArrowUpRight size={15} />
          </Link>
          <small>{t("footer.rights")}</small>
        </div>
      </section>

      {related.length > 0 && (
        <section className="book-related">
          <SectionHeading
            eyebrow={book.category_name || copy.category}
            title={copy.related}
            action={
              <Link to={`/catalog?category=${book.category ?? ""}`} className="btn btn-ghost btn-sm">
                {t("action.viewAll")} <ArrowUpRight size={14} />
              </Link>
            }
          />
          <div className="book-grid">
            {related.map((entry) => (
              <BookCard key={entry.id} book={entry} categoryName={entry.category_name} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function OfferRow({ offer }: { offer: Listing }) {
  const { t, locale } = useI18n();
  const cart = useCart();
  const toast = useToast();
  const primary = offer.images.find((image) => image.is_primary) ?? offer.images[0];
  const inCart = cart.has(offer.id);
  return (
    <div className="offer-row">
      <Link to={`/listings/${offer.id}`} className="offer-thumb" aria-label={offer.book_title}>
        {primary ? (
          <img src={primary.image} alt="" loading="lazy" />
        ) : (
          <CatalogCover
            title={offer.book_title}
            author={offer.author}
            editionLabel={offer.book_edition.edition_number}
            seed={offer.book_edition.id}
            compact
          />
        )}
      </Link>
      <div className="offer-info">
        <div className="offer-info-top">
          <span className="offer-seller">
            {offer.seller.is_verified_student ? (
              <UserRoundCheck size={14} />
            ) : (
              <Store size={14} />
            )}
            {offer.seller.display_name}
            {offer.seller.is_verified_student && (
              <span className="verified-label">{t("common.verifiedSeller")}</span>
            )}
          </span>
          <ListingStatusBadge status={offer.status} label={formatListingStatus(offer.status, t)} />
        </div>
        <div className="offer-info-bottom">
          <ConditionBadge label={formatCondition(offer.condition, t)} />
          <span className="offer-date">{formatDate(offer.published_at, locale)}</span>
        </div>
        {offer.defects_description && (
          <p className="offer-defects">{offer.defects_description}</p>
        )}
      </div>
      <div className="offer-price-block">
        <Money rial={offer.price_rial} showToman />
        <div className="offer-actions">
          <Button
            variant={inCart ? "quiet" : "secondary"}
            size="sm"
            icon={<ShoppingBag size={14} />}
            disabled={offer.status !== "ACTIVE"}
            onClick={() => {
              const ok = cart.add(offer);
              toast.push(
                ok ? t("action.addToCart") : t("state.emptyBody"),
                ok ? "success" : "error",
              );
            }}
          >
            {inCart ? t("action.goToCart") : t("action.addToCart")}
          </Button>
          <Link to={`/listings/${offer.id}`} className="btn btn-ghost btn-sm">
            {t("action.view")}
          </Link>
        </div>
      </div>
    </div>
  );
}

const reportReasons = ["WRONG_INFO", "FRAUD", "PROHIBITED", "OTHER"] as const;

export function ListingDetailPage() {
  const { id } = useParams();
  const { t, lang, locale } = useI18n();
  const { user } = useAuth();
  const cart = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const numericId = Number(id);
  const valid = Number.isInteger(numericId) && numericId > 0;

  const copy = {
    fa: {
      back: "بازگشت",
      buy: "ثبت سفارش",
      addToCart: "افزودن به سبد",
      inCart: "در سبد شما",
      ownListing: "این آگهی شماست",
      reserved: "این نسخه رزرو شده است",
      unavailable: "این آگهی قابل خرید نیست",
      seller: "فروشنده",
      sellerNote: "تلفن طرفین فقط پس از پرداخت تأییدشده از سرور نمایش داده می‌شود؛ در این صفحه شماره‌ای نمایش داده نمی‌شود.",
      details: "مشخصات نسخه",
      description: "توضیح فروشنده",
      defects: "عیب‌ها و وضعیت دقیق",
      noDescription: "فروشنده توضیحی ثبت نکرده است.",
      noDefects: "عیبی اعلام نشده است.",
      similar: "آگهی‌های همین نسخه",
      similarBody: "فقط نسخهٔ دقیقاً یکسان؛ نه کتاب دیگر.",
      request: "درخواست تأمین",
      report: "گزارش آگهی",
      reportTitle: "گزارش تخلف یا اطلاعات نادرست",
      reportBody: "گزارش شما برای بررسی مدیریت ارسال می‌شود. لطفاً دقیق بنویسید چه چیزی اشتباه است.",
      reportReason: "دلیل گزارش",
      reportDescription: "توضیح",
      reportSubmit: "ارسال گزارش",
      reportDone: "گزارش ارسال شد و در صف بررسی قرار گرفت.",
      orderTitle: "تأیید ثبت سفارش",
      orderBody: "با ثبت سفارش، این نسخه برای شما رزرو می‌شود. پرداخت بلافاصله انجام نمی‌شود و وضعیت مالی فقط از سرور خوانده می‌شود.",
      orderConfirm: "بله، سفارش را ثبت کن",
      orderWorking: "در حال ثبت سفارش…",
      orderError: "سفارش ثبت نشد",
      loginToBuy: "برای خرید وارد شوید",
      share: "کپی نشانی",
      published: "انتشار",
      conditionReported: "گزارش‌شده",
      noImages: "فروشنده تصویری آپلود نکرده؛ طراحی تایپوگرافیک نمایش داده می‌شود.",
      noticeDisabledPayment: "پرداخت در محیط فعلی ممکن است غیرفعال باشد؛ در صفحهٔ سفارش وضعیت واقعی نمایش داده می‌شود.",
      reasonWrong: "اطلاعات نادرست",
      reasonFraud: "احتمال کلاهبرداری",
      reasonProhibited: "محتوای غیرمجاز",
      reasonOther: "دلیل دیگر",
      backToBook: "صفحهٔ کتاب",
    },
    en: {
      back: "Back",
      buy: "Place order",
      addToCart: "Add to selection",
      inCart: "In your selection",
      ownListing: "This is your listing",
      reserved: "This copy is reserved",
      unavailable: "This listing cannot be purchased",
      seller: "Seller",
      sellerNote: "Phone numbers are only exposed after a verified payment; none is shown on this page.",
      details: "Copy details",
      description: "Seller description",
      defects: "Defects and exact condition",
      noDescription: "The seller did not add a description.",
      noDefects: "No defects were declared.",
      similar: "Listings for this exact edition",
      similarBody: "Only the identical edition — not another book.",
      request: "Request sourcing",
      report: "Report listing",
      reportTitle: "Report prohibited content or wrong information",
      reportBody: "Your report is sent for moderation. Please state exactly what is wrong.",
      reportReason: "Reason",
      reportDescription: "Details",
      reportSubmit: "Send report",
      reportDone: "Report submitted and queued for review.",
      orderTitle: "Confirm order",
      orderBody: "Placing the order reserves this copy for you. Payment does not happen immediately; financial status is read from the server only.",
      orderConfirm: "Yes, place the order",
      orderWorking: "Placing order…",
      orderError: "Order failed",
      loginToBuy: "Sign in to buy",
      share: "Copy link",
      published: "Published",
      conditionReported: "Reported",
      noImages: "The seller uploaded no photo; a typographic design is shown.",
      noticeDisabledPayment: "Payments may be disabled in this environment; the order page shows the real server state.",
      reasonWrong: "Wrong information",
      reasonFraud: "Suspected fraud",
      reasonProhibited: "Prohibited content",
      reasonOther: "Other reason",
      backToBook: "Book page",
    },
  }[lang];

  const listingState = useAsync(
    async () => {
      if (!valid) {
        throw new ApiError("Listing not found.", { status: 404, code: "not_found" });
      }
      return listingsApi.detail(numericId);
    },
    [numericId, valid],
  );

  const listing = listingState.data;

  const similarState = useAsync(
    async () => {
      if (!listing) return null;
      return listingsApi.list({
        book_edition: listing.book_edition.id,
        page_size: 20,
      });
    },
    [listing?.book_edition.id],
  );

  const [imageIndex, setImageIndex] = useState(0);
  useEffect(() => {
    setImageIndex(0);
  }, [listing?.id]);

  const [buyOpen, setBuyOpen] = useState(false);
  const [buyBusy, setBuyBusy] = useState(false);
  const [buyError, setBuyError] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<(typeof reportReasons)[number]>("WRONG_INFO");
  const [reportDescription, setReportDescription] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  useDocumentTitle(listing?.book_title ?? t("nav.catalog"));

  if (listingState.loading) {
    return (
      <div className="route-view container">
        <LoadingState rows={6} />
      </div>
    );
  }
  if (listingState.error || !listing) {
    return (
      <div className="route-view container">
        <ErrorState error={listingState.error} onRetry={listingState.reload} />
      </div>
    );
  }

  const images = listing.images;
  const primary = images[imageIndex] ?? images[0];
  const isOwner = user?.id === listing.seller.id;
  const canBuy = listing.status === "ACTIVE" && !isOwner;
  const inCart = cart.has(listing.id);
  const activeSimilar = (similarState.data?.results ?? []).filter(
    (entry) => entry.id !== listing.id && entry.status === "ACTIVE",
  );
  const reportLabels: Record<(typeof reportReasons)[number], string> = {
    WRONG_INFO: copy.reasonWrong,
    FRAUD: copy.reasonFraud,
    PROHIBITED: copy.reasonProhibited,
    OTHER: copy.reasonOther,
  };

  const startBuy = () => {
    if (!user) {
      navigate("/auth", { state: { from: `/listings/${listing.id}` } });
      return;
    }
    setBuyError(null);
    setBuyOpen(true);
  };

  const placeOrder = async () => {
    setBuyBusy(true);
    setBuyError(null);
    try {
      const order = await ordersApi.create(listing.id);
      toast.push(t("action.order"), "success");
      setBuyOpen(false);
      navigate(`/account/orders/${order.id}`);
    } catch (caught) {
      if (caught instanceof ApiError) {
        setBuyError(caught.message);
      } else {
        setBuyError(t("state.errorBody"));
      }
    } finally {
      setBuyBusy(false);
    }
  };

  const submitReport = async () => {
    if (!user) {
      navigate("/auth", { state: { from: `/listings/${listing.id}` } });
      return;
    }
    setReportBusy(true);
    setReportError(null);
    try {
      await listingsApi.report(listing.id, reportReason, reportDescription);
      toast.push(copy.reportDone, "success");
      setReportOpen(false);
      setReportDescription("");
      setReportReason("WRONG_INFO");
    } catch (caught) {
      setReportError(caught instanceof Error ? caught.message : t("state.errorBody"));
    } finally {
      setReportBusy(false);
    }
  };

  return (
    <div className="route-view container listing-detail-page">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/catalog">{t("nav.catalog")}</Link>
        <span>/</span>
        <Link to={`/books/${listing.book_edition.book}`}>{listing.book_title}</Link>
        <span>/</span>
        <span>
          {t("common.edition")} {listing.book_edition.edition_number}
        </span>
      </nav>

      <div className="listing-detail-grid">
        <section className="listing-gallery">
          <div className="listing-gallery-main">
            {primary ? (
              <img src={primary.image} alt={`${listing.book_title} — ${formatCondition(listing.condition, t)}`} />
            ) : (
              <div className="gallery-fallback">
                <CatalogCover
                  title={listing.book_title}
                  author={listing.author}
                  editionLabel={listing.book_edition.edition_number}
                  publisher={listing.book_edition.publisher}
                  seed={listing.book_edition.id}
                />
                <span className="photo-missing">
                  <ImageOff size={14} /> {copy.noImages}
                </span>
              </div>
            )}
            <div className="gallery-badges">
              <ConditionBadge label={formatCondition(listing.condition, t)} />
              <ListingStatusBadge
                status={listing.status}
                label={formatListingStatus(listing.status, t)}
              />
            </div>
          </div>
          {images.length > 1 && (
            <div className="listing-thumbs" role="tablist" aria-label={listing.book_title}>
              {images.map((image, index) => (
                <button
                  key={image.id}
                  type="button"
                  role="tab"
                  aria-selected={index === imageIndex}
                  className={index === imageIndex ? "active" : ""}
                  onClick={() => setImageIndex(index)}
                >
                  <img src={image.image} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
          <div className="gallery-note">
            <ImageOff size={13} /> {primary ? t("footer.rights") : copy.noImages}
          </div>
        </section>

        <section className="listing-purchase">
          <div className="listing-title-row">
            <span className="eyebrow">{listing.book_edition.publisher || listing.book_title}</span>
            <h1>{listing.book_title}</h1>
            <p className="listing-detail-author">{listing.author}</p>
          </div>
          <div className="listing-price-panel">
            <div>
              <span className="price-label">{t("common.price")}</span>
              <Money rial={listing.price_rial} showToman />
              <small>{formatMoney(listing.price_rial, locale, t("common.rial"))}</small>
            </div>
            <Badge tone={listing.seller.is_verified_student ? "success" : "warning"} dot>
              {listing.seller.is_verified_student
                ? t("common.verifiedSeller")
                : t("common.unverifiedSeller")}
            </Badge>
          </div>

          <div className="purchase-actions">
            {canBuy ? (
              <>
                <Button size="lg" onClick={startBuy} icon={<ShoppingBag size={17} />}>
                  {copy.buy}
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={() => {
                    const ok = cart.add(listing);
                    toast.push(
                      ok ? t("action.addToCart") : t("state.emptyBody"),
                      ok ? "success" : "error",
                    );
                  }}
                  icon={<BookMarked size={17} />}
                >
                  {inCart ? copy.inCart : copy.addToCart}
                </Button>
              </>
            ) : (
              <>
                <Button size="lg" disabled>
                  {isOwner
                    ? copy.ownListing
                    : listing.status === "RESERVED"
                      ? copy.reserved
                      : copy.unavailable}
                </Button>
                {isOwner && (
                  <Link to="/seller/listings" className="btn btn-secondary btn-lg">
                    <Store size={16} /> {t("nav.sell")}
                  </Link>
                )}
              </>
            )}
          </div>

          {!user && (
            <InlineNote tone="info">
              <Link to="/auth" state={{ from: `/listings/${listing.id}` }} className="text-link">
                {copy.loginToBuy} <ArrowUpRight size={14} />
              </Link>
            </InlineNote>
          )}

          <InlineNote tone="warn">{copy.noticeDisabledPayment}</InlineNote>

          <div className="seller-card">
            <span className="seller-avatar">
              {listing.seller.display_name.slice(0, 1) || "C"}
            </span>
            <div>
              <span className="eyebrow">{copy.seller}</span>
              <strong>{listing.seller.display_name}</strong>
              <span>
                {listing.seller.is_verified_student ? (
                  <>
                    <UserRoundCheck size={13} /> {t("common.verifiedSeller")}
                  </>
                ) : (
                  <>
                    <MailWarning size={13} /> {t("common.unverifiedSeller")}
                  </>
                )}
              </span>
            </div>
          </div>
          <p className="seller-note">
            <ShieldCheck size={13} /> {copy.sellerNote}
          </p>

          <div className="purchase-secondary">
            <button
              type="button"
              className="text-link"
              onClick={() => {
                void navigator.clipboard?.writeText(window.location.href);
                toast.push(t("action.copied"), "success");
              }}
            >
              {copy.share}
            </button>
            <button
              type="button"
              className="text-link danger-link"
              onClick={() => {
                if (!user) {
                  navigate("/auth", { state: { from: `/listings/${listing.id}` } });
                  return;
                }
                setReportOpen(true);
              }}
            >
              <Flag size={14} /> {copy.report}
            </button>
          </div>
        </section>
      </div>

      <div className="listing-info-grid">
        <section className="info-card">
          <div className="info-card-head">
            <CalendarDays size={17} />
            <h2>{copy.details}</h2>
          </div>
          <DataRow label={t("common.edition")}>{listing.book_edition.edition_number}</DataRow>
          <DataRow label={t("common.publisher")}>{listing.book_edition.publisher || t("state.none")}</DataRow>
          <DataRow label={t("common.year")}>{listing.book_edition.print_year ?? t("state.none")}</DataRow>
          <DataRow label={t("common.language")}>{listing.book_edition.language}</DataRow>
          <DataRow label={t("common.pages")}>{listing.book_edition.page_count ?? t("state.none")}</DataRow>
          <DataRow label={t("common.isbn")}>{listing.book_edition.isbn || t("state.none")}</DataRow>
          <DataRow label={t("common.cover")}>{listing.book_edition.cover_type || t("state.none")}</DataRow>
          <DataRow label={copy.published}>
            {formatDate(listing.published_at, locale)}
          </DataRow>
        </section>

        <section className="info-card">
          <div className="info-card-head">
            <BookMarked size={17} />
            <h2>{copy.description}</h2>
          </div>
          <p className="long-text">{listing.description || copy.noDescription}</p>
          <div className="info-card-head">
            <CheckCircle2 size={17} />
            <h2>{copy.defects}</h2>
          </div>
          <p className="long-text">{listing.defects_description || copy.noDefects}</p>
          <Link to={`/books/${listing.book_edition.book}`} className="text-link">
            <ArrowLeft size={14} /> {copy.backToBook}
          </Link>
        </section>
      </div>

      <section className="listing-similar">
        <SectionHeading
          eyebrow={t("common.edition")}
          title={copy.similar}
          description={copy.similarBody}
        />
        {similarState.loading ? (
          <LoadingState rows={2} compact />
        ) : activeSimilar.length === 0 ? (
          <EmptyState
            title={copy.unavailable}
            body={copy.similarBody}
            icon={<PackageSearch size={22} />}
            compact
            action={
              <Link to="/account/book-requests" className="btn btn-secondary btn-sm">
                {copy.request} <ArrowUpRight size={14} />
              </Link>
            }
          />
        ) : (
          <div className="listing-grid">
            {activeSimilar.map((entry) => (
              <ListingCard key={entry.id} listing={entry} />
            ))}
          </div>
        )}
      </section>

      <Modal
        open={buyOpen}
        onClose={() => setBuyOpen(false)}
        title={copy.orderTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setBuyOpen(false)}>
              {t("action.cancel")}
            </Button>
            <Button onClick={placeOrder} loading={buyBusy}>
              {buyBusy ? copy.orderWorking : copy.orderConfirm}
            </Button>
          </>
        }
      >
        <div className="order-confirm-summary">
          <div className="order-confirm-title">
            <CatalogCover
              title={listing.book_title}
              author={listing.author}
              seed={listing.book_edition.id}
              compact
            />
            <div>
              <strong>{listing.book_title}</strong>
              <span>{listing.author}</span>
              <span>
                {t("common.edition")} {listing.book_edition.edition_number} ·{" "}
                {listing.book_edition.publisher}
              </span>
            </div>
          </div>
          <DataRow label={t("common.condition")}>{formatCondition(listing.condition, t)}</DataRow>
          <DataRow label={t("common.seller")}>{listing.seller.display_name}</DataRow>
          <DataRow label={t("common.price")}>
            <Money rial={listing.price_rial} showToman />
          </DataRow>
          <InlineNote tone="warn">{copy.orderBody}</InlineNote>
          {buyError && <InlineNote tone="danger" title={copy.orderError}>{buyError}</InlineNote>}
        </div>
      </Modal>

      <Modal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title={copy.reportTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setReportOpen(false)}>
              {t("action.cancel")}
            </Button>
            <Button onClick={submitReport} loading={reportBusy} variant="danger">
              {copy.reportSubmit}
            </Button>
          </>
        }
      >
        <p className="modal-lede">{copy.reportBody}</p>
        <SelectField
          label={copy.reportReason}
          value={reportReason}
          onChange={(event) => setReportReason(event.target.value as (typeof reportReasons)[number])}
        >
          {reportReasons.map((reason) => (
            <option key={reason} value={reason}>
              {reportLabels[reason]}
            </option>
          ))}
        </SelectField>
        <TextAreaField
          label={copy.reportDescription}
          value={reportDescription}
          onChange={(event) => setReportDescription(event.target.value)}
          maxLength={2000}
          rows={4}
        />
        {reportError && <InlineNote tone="danger">{reportError}</InlineNote>}
      </Modal>
    </div>
  );
}

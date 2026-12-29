import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowUpRight,
  BookOpenCheck,
  CheckCircle2,
  Clock3,
  FileSearch,
  Hourglass,
  Inbox,
  Info,
  LockKeyhole,
  PackageCheck,
  Plus,
  ShoppingBag,
  Sparkles,
  XCircle,
} from "lucide-react";
import { ApiError } from "../api/client";
import { sourcingApi } from "../api/endpoints";
import type { BookRequest, SourcingOffer } from "../api/types";
import { useAuth } from "../lib/auth";
import { useI18n } from "../lib/i18n";
import { useToast } from "../lib/toast";
import { useAsync, useDocumentTitle } from "../lib/useAsync";
import { formatDateTime, formatNumber, formatRelative } from "../lib/format";
import {
  Badge,
  Button,
  DataRow,
  EmptyState,
  ErrorState,
  InlineNote,
  LoadingState,
  Modal,
  Money,
  PageHeader,
  SectionHeading,
  TextAreaField,
  TextField,
  fieldError,
} from "../components/ui";

const REQUEST_STATUS_TONE: Record<string, "neutral" | "info" | "success" | "warning" | "muted" | "danger"> = {
  OPEN: "info",
  QUOTED: "warning",
  ACCEPTED: "success",
  FULFILLED: "success",
  CANCELLED: "muted",
  EXPIRED: "muted",
};

function requestStatusLabel(status: string, lang: "fa" | "en"): string {
  const fa: Record<string, string> = {
    OPEN: "باز — در انتظار پیشنهاد",
    QUOTED: "پیشنهاد رسیده",
    ACCEPTED: "پذیرفته‌شده",
    FULFILLED: "تأمین‌شده",
    CANCELLED: "لغو‌شده",
    EXPIRED: "منقضی",
  };
  const en: Record<string, string> = {
    OPEN: "Open — awaiting offers",
    QUOTED: "Offer received",
    ACCEPTED: "Accepted",
    FULFILLED: "Fulfilled",
    CANCELLED: "Cancelled",
    EXPIRED: "Expired",
  };
  return (lang === "fa" ? fa : en)[status] ?? status;
}

function offerStatusLabel(status: string, lang: "fa" | "en"): string {
  const fa: Record<string, string> = {
    ACTIVE: "فعال",
    ACCEPTED: "پذیرفته‌شده",
    EXPIRED: "منقضی",
    CANCELLED: "لغو‌شده",
  };
  const en: Record<string, string> = {
    ACTIVE: "Active",
    ACCEPTED: "Accepted",
    EXPIRED: "Expired",
    CANCELLED: "Cancelled",
  };
  return (lang === "fa" ? fa : en)[status] ?? status;
}

export function SourcingPage() {
  const { t, lang, locale } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [isbn, setIsbn] = useState("");
  const [editionNotes, setEditionNotes] = useState("");
  const [budget, setBudget] = useState("");
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<ApiError | null>(null);
  const [cancelTarget, setCancelTarget] = useState<BookRequest | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [acceptTarget, setAcceptTarget] = useState<SourcingOffer | null>(null);
  const [acceptBusy, setAcceptBusy] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);

  useDocumentTitle(t("nav.sourcing"));

  const state = useAsync(async () => {
    const [requests, offers] = await Promise.all([
      sourcingApi.requests({ page_size: 100 }),
      sourcingApi.offers({ page_size: 100 }),
    ]);
    return { requests, offers };
  }, []);

  const copy = {
    fa: {
      eyebrow: "جست‌وجوی کتاب ناموجود",
      title: "تأمین کتاب",
      lede: "کتابی که در بازار نیست را ثبت کنید. مدیریت درخواست را بررسی می‌کند و پیشنهادهای واقعی تأمین برای شما قابل پذیرش می‌شوند.",
      newRequest: "درخواست کتاب",
      gateTitle: "درخواست تأمین برای دانشجویان تأییدشده است",
      gateBody: "سرور فقط برای دانشجویان تأییدشده درخواست تأمین و پذیرش پیشنهاد را مجاز می‌کند. ابتدا تأیید دانشجویی را کامل کنید.",
      gateCta: "رفتن به تأیید",
      loginTitle: "برای ثبت درخواست وارد شوید",
      loginBody: "درخواست‌های تأمین به حساب شما گره می‌خورند؛ ابتدا وارد شوید یا حساب بسازید.",
      loginCta: "ورود به حساب",
      how: "چطور کار می‌کند",
      step1: "درخواست را با عنوان، نویسنده و شابک ثبت می‌کنید.",
      step2: "مدیریت امکان تأمین را بررسی می‌کند و در صورت وجود، پیشنهاد واقعی ثبت می‌شود.",
      step3: "شما پیشنهاد فعال را می‌پذیرید؛ یک سفارش تأمین‌شده با قیمت و انقضای مشخص ساخته می‌شود.",
      step4: "پرداخت و تحویل را از صفحهٔ سفارش پیگیری می‌کنید.",
      noPublicOffer: "در این نسخه، فرم عمومی ثبت پیشنهاد وجود ندارد؛ پیشنهادها سمت مدیریت/تأمین‌کننده ثبت می‌شوند.",
      requests: "درخواست‌های من",
      requestsBody: "هر درخواست وضعیت واقعی و یادداشت مدیریت را نشان می‌دهد.",
      offers: "پیشنهادهای تأمین",
      offersBody: "فقط پیشنهادهای فعال برای درخواست‌های شما اینجا می‌آیند.",
      noRequests: "هنوز درخواستی ثبت نکرده‌اید",
      noRequestsBody: "کتاب ناموجود را ثبت کنید تا مسیر تأمین آغاز شود.",
      noOffers: "پیشنهاد فعالی نیست",
      noOffersBody: "وقتی مدیریت پیشنهاد تأمین ثبت کند، اینجا با قیمت و انقضا نمایش داده می‌شود.",
      status: "وضعیت",
      created: "ثبت",
      budget: "سقف بودجه",
      isbn: "شابک",
      author: "نویسنده",
      editionNotes: "توضیح نسخه",
      adminNote: "یادداشت مدیریت",
      cancel: "لغو درخواست",
      cancelTitle: "لغو درخواست تأمین",
      cancelBody: "درخواست باز یا دارای پیشنهاد قابل لغو است. پیشنهادهای فعال آن نیز لغو می‌شوند.",
      cancelReason: "دلیل لغو",
      cancelSubmit: "لغو درخواست",
      cancelled: "درخواست لغو شد.",
      accept: "پذیرش پیشنهاد",
      acceptTitle: "پذیرش پیشنهاد تأمین",
      acceptBody: "با پذیرش، یک سفارش تأمین‌شده با همین قیمت ساخته می‌شود و موجودی رزرو می‌شود. سپس از صفحهٔ سفارش پرداخت را آغاز می‌کنید.",
      acceptPrice: "قیمت پیشنهاد",
      acceptQty: "تعداد قابل تأمین",
      acceptExpires: "انقضای پیشنهاد",
      acceptSubmit: "پذیرش و ساخت سفارش",
      accepted: "پیشنهاد پذیرفته شد؛ سفارش ساخته شد.",
      offerExpired: "این پیشنهاد منقضی شده است.",
      offerActive: "فعال",
      emptyOffersLink: "رفتن به سفارش‌ها",
      formTitle: "ثبت درخواست کتاب",
      formBody: "هر چه دقیق‌تر بنویسید، امکان تأمین بهتر است. حداقل عنوان لازم است.",
      titleLabel: "عنوان کتاب",
      authorLabel: "نویسنده",
      isbnLabel: "شابک (اختیاری)",
      editionLabel: "نسخه/ویرایش مورد نظر (اختیاری)",
      budgetLabel: "سقف بودجه (ریال، اختیاری)",
      submit: "ثبت درخواست",
      submitting: "در حال ثبت…",
      submitted: "درخواست تأمین ثبت شد.",
      titleRequired: "عنوان کتاب را وارد کنید.",
      statOpen: "درخواست باز",
      statOffers: "پیشنهاد فعال",
      statAccepted: "پذیرفته‌شده",
      statFulfilled: "تأمین‌شده",
      expireIn: "انقضا",
      quantity: "تعداد",
      notes: "یادداشت",
      trust: "بدون نمایش موجودی ساختگی؛ موجودی و قیمت دقیقاً همان چیزی است که سرور برمی‌گرداند.",
      viewOrder: "سفارش ساخته‌شده",
      openOrders: "سفارش‌های من",
      inactiveOffer: "این پیشنهاد دیگر فعال نیست.",
      acceptFailed: "پذیرش پیشنهاد انجام نشد.",
      offersCount: "پیشنهاد",
      requestHint: "پس از ثبت، وضعیت از OPEN به QUOTED تغییر می‌کند اگر پیشنهادی ثبت شود.",
    },
    en: {
      eyebrow: "Search for a missing book",
      title: "Book sourcing",
      lede: "Request a book that isn't on the market. An administrator reviews it and real sourcing offers become acceptable for you.",
      newRequest: "Request a book",
      gateTitle: "Sourcing requests are for verified students",
      gateBody: "The server only allows verified students to submit requests and accept offers. Complete student verification first.",
      gateCta: "Go to verification",
      loginTitle: "Sign in to submit a request",
      loginBody: "Sourcing requests belong to your account; sign in or create an account first.",
      loginCta: "Sign in",
      how: "How it works",
      step1: "You submit a request with title, author and ISBN.",
      step2: "An administrator checks availability and records a real offer if one exists.",
      step3: "You accept an active offer; a supplied order is created with a fixed price and expiry.",
      step4: "Track payment and handover from the order page.",
      noPublicOffer: "There is no public offer form in this build; offers are recorded by admin/supply staff.",
      requests: "My requests",
      requestsBody: "Every request shows its real status and admin note.",
      offers: "Sourcing offers",
      offersBody: "Only active offers for your requests appear here.",
      noRequests: "No requests yet",
      noRequestsBody: "Submit a missing book to start the sourcing path.",
      noOffers: "No active offers",
      noOffersBody: "When an administrator records an offer, it appears here with price and expiry.",
      status: "Status",
      created: "Created",
      budget: "Budget cap",
      isbn: "ISBN",
      author: "Author",
      editionNotes: "Edition notes",
      adminNote: "Admin note",
      cancel: "Cancel request",
      cancelTitle: "Cancel sourcing request",
      cancelBody: "An open or quoted request can be cancelled. Its active offers are cancelled too.",
      cancelReason: "Cancellation reason",
      cancelSubmit: "Cancel request",
      cancelled: "Request cancelled.",
      accept: "Accept offer",
      acceptTitle: "Accept sourcing offer",
      acceptBody: "Accepting creates a supplied order at this price and reserves inventory. You then initiate payment from the order page.",
      acceptPrice: "Offer price",
      acceptQty: "Available quantity",
      acceptExpires: "Offer expiry",
      acceptSubmit: "Accept and create order",
      accepted: "Offer accepted; order created.",
      offerExpired: "This offer has expired.",
      offerActive: "Active",
      emptyOffersLink: "Go to orders",
      formTitle: "Submit a book request",
      formBody: "The more precise the request, the better the sourcing chance. At least a title is required.",
      titleLabel: "Book title",
      authorLabel: "Author",
      isbnLabel: "ISBN (optional)",
      editionLabel: "Preferred edition (optional)",
      budgetLabel: "Budget cap (IRR, optional)",
      submit: "Submit request",
      submitting: "Submitting…",
      submitted: "Sourcing request submitted.",
      titleRequired: "Enter the book title.",
      statOpen: "Open requests",
      statOffers: "Active offers",
      statAccepted: "Accepted",
      statFulfilled: "Fulfilled",
      expireIn: "Expires",
      quantity: "Quantity",
      notes: "Notes",
      trust: "No invented stock; availability and price are exactly what the server returns.",
      viewOrder: "Created order",
      openOrders: "My orders",
      inactiveOffer: "This offer is no longer active.",
      acceptFailed: "Offer acceptance failed.",
      offersCount: "offers",
      requestHint: "After submission, status moves from OPEN to QUOTED when an offer is recorded.",
    },
  }[lang];

  const requests = state.data?.requests.results ?? [];
  const offers = state.data?.offers.results ?? [];
  const activeOffers = offers.filter((offer) => offer.status === "ACTIVE");
  const requestById = useMemo(() => {
    const map = new Map<number, BookRequest>();
    requests.forEach((request) => map.set(request.id, request));
    return map;
  }, [requests]);
  const counts = {
    open: requests.filter((request) => request.status === "OPEN" || request.status === "QUOTED").length,
    offers: activeOffers.length,
    accepted: requests.filter((request) => request.status === "ACCEPTED").length,
    fulfilled: requests.filter((request) => request.status === "FULFILLED").length,
  };

  const openForm = () => {
    setFormError(null);
    setFormOpen(true);
  };

  const submitRequest = async () => {
    if (!title.trim()) {
      setFormError(new ApiError(copy.titleRequired));
      return;
    }
    setFormBusy(true);
    setFormError(null);
    try {
      await sourcingApi.createRequest({
        title: title.trim(),
        author: author.trim(),
        isbn: isbn.trim(),
        edition_notes: editionNotes.trim(),
        max_budget_rial: budget ? Number(budget) : null,
      });
      toast.push(copy.submitted, "success");
      setFormOpen(false);
      setTitle("");
      setAuthor("");
      setIsbn("");
      setEditionNotes("");
      setBudget("");
      state.reload();
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught : new ApiError(t("state.errorBody")));
    } finally {
      setFormBusy(false);
    }
  };

  const submitCancel = async () => {
    if (!cancelTarget) return;
    setCancelBusy(true);
    setCancelError(null);
    try {
      await sourcingApi.cancelRequest(cancelTarget.id, cancelReason.trim());
      toast.push(copy.cancelled, "info");
      setCancelTarget(null);
      setCancelReason("");
      state.reload();
    } catch (caught) {
      setCancelError(caught instanceof ApiError ? caught.message : t("state.errorBody"));
    } finally {
      setCancelBusy(false);
    }
  };

  const submitAccept = async () => {
    if (!acceptTarget) return;
    setAcceptBusy(true);
    setAcceptError(null);
    try {
      const result = await sourcingApi.acceptOffer(acceptTarget.id);
      toast.push(copy.accepted, "success");
      setAcceptTarget(null);
      navigate(`/account/orders/${result.order_id}`);
    } catch (caught) {
      setAcceptError(caught instanceof ApiError ? caught.message : t("state.errorBody"));
    } finally {
      setAcceptBusy(false);
    }
  };

  if (!user) {
    return (
      <div className="route-view container sourcing-page">
        <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />
        <div className="sourcing-hero">
          <div className="sourcing-hero-copy">
            <span className="sourcing-emblem">
              <FileSearch size={28} />
            </span>
            <h2>{copy.loginTitle}</h2>
            <p>{copy.loginBody}</p>
            <Link to="/auth" state={{ from: "/sourcing" }} className="btn btn-primary">
              {copy.loginCta} <ArrowUpRight size={15} />
            </Link>
          </div>
          <ol className="sourcing-steps">
            <li>
              <span>1</span>
              {copy.step1}
            </li>
            <li>
              <span>2</span>
              {copy.step2}
            </li>
            <li>
              <span>3</span>
              {copy.step3}
            </li>
            <li>
              <span>4</span>
              {copy.step4}
            </li>
          </ol>
        </div>
        <InlineNote tone="info">{copy.noPublicOffer}</InlineNote>
      </div>
    );
  }

  const verified = user.profile_status === "VERIFIED";

  return (
    <div className="route-view container sourcing-page">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.lede}
        actions={
          verified ? (
            <Button onClick={openForm} icon={<Plus size={16} />}>
              {copy.newRequest}
            </Button>
          ) : (
            <Link to="/account/verification" className="btn btn-secondary">
              {copy.gateCta} <ArrowUpRight size={14} />
            </Link>
          )
        }
      />

      {!verified && (
        <div className="verification-banner warn">
          <span className="verification-banner-icon">
            <LockKeyhole size={24} />
          </span>
          <div>
            <h2>{copy.gateTitle}</h2>
            <p>{copy.gateBody}</p>
          </div>
          <div className="verification-banner-actions">
            <Link to="/account/verification" className="btn btn-primary btn-sm">
              {copy.gateCta} <ArrowUpRight size={14} />
            </Link>
          </div>
        </div>
      )}

      <div className="sourcing-stats">
        <div className="sourcing-stat">
          <span>{copy.statOpen}</span>
          <strong>{formatNumber(counts.open, locale)}</strong>
        </div>
        <div className="sourcing-stat accent">
          <span>{copy.statOffers}</span>
          <strong>{formatNumber(counts.offers, locale)}</strong>
        </div>
        <div className="sourcing-stat">
          <span>{copy.statAccepted}</span>
          <strong>{formatNumber(counts.accepted, locale)}</strong>
        </div>
        <div className="sourcing-stat">
          <span>{copy.statFulfilled}</span>
          <strong>{formatNumber(counts.fulfilled, locale)}</strong>
        </div>
      </div>

      <div className="sourcing-how">
        <h2>
          <Sparkles size={17} /> {copy.how}
        </h2>
        <ol>
          <li>{copy.step1}</li>
          <li>{copy.step2}</li>
          <li>{copy.step3}</li>
          <li>{copy.step4}</li>
        </ol>
        <InlineNote tone="info">{copy.noPublicOffer}</InlineNote>
      </div>

      {state.loading ? (
        <LoadingState rows={6} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : (
        <div className="sourcing-layout">
          <section className="sourcing-requests">
            <SectionHeading
              eyebrow={`${formatNumber(requests.length, locale)}`}
              title={copy.requests}
              description={copy.requestsBody}
            />
            {requests.length === 0 ? (
              <EmptyState
                title={copy.noRequests}
                body={copy.noRequestsBody}
                icon={<BookOpenCheck size={24} />}
                action={
                  verified ? (
                    <Button size="sm" onClick={openForm}>
                      {copy.newRequest}
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <ul className="request-list">
                {requests.map((request) => {
                  const requestOffers = offers.filter(
                    (offer) => offer.book_request === request.id,
                  );
                  const activeCount = requestOffers.filter((offer) => offer.status === "ACTIVE").length;
                  return (
                    <li key={request.id} className="request-card">
                      <div className="request-card-head">
                        <div>
                          <span className="mono small">#{request.id}</span>
                          <h3>{request.title}</h3>
                          <span className="request-author">{request.author || "—"}</span>
                        </div>
                        <Badge tone={REQUEST_STATUS_TONE[request.status] ?? "neutral"}>
                          {requestStatusLabel(request.status, lang)}
                        </Badge>
                      </div>
                      <div className="request-meta">
                        {request.isbn && (
                          <span>
                            ISBN: <span dir="ltr">{request.isbn}</span>
                          </span>
                        )}
                        {request.max_budget_rial !== null && (
                          <span>
                            {copy.budget}: <Money rial={request.max_budget_rial} showToman />
                          </span>
                        )}
                        <span>
                          {copy.created}: {formatDateTime(request.created_at, locale)}
                        </span>
                        {requestOffers.length > 0 && (
                          <span>
                            {formatNumber(requestOffers.length, locale)} {copy.offersCount} ·{" "}
                            {formatNumber(activeCount, locale)} {copy.offerActive}
                          </span>
                        )}
                      </div>
                      {request.edition_notes && (
                        <p className="request-note">
                          <Info size={13} /> {request.edition_notes}
                        </p>
                      )}
                      {request.admin_note && (
                        <InlineNote tone="info" title={copy.adminNote}>
                          {request.admin_note}
                        </InlineNote>
                      )}
                      <div className="request-actions">
                        {(request.status === "OPEN" || request.status === "QUOTED") && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setCancelTarget(request);
                              setCancelReason("");
                              setCancelError(null);
                            }}
                            icon={<XCircle size={14} />}
                          >
                            {copy.cancel}
                          </Button>
                        )}
                        {requestOffers.some((offer) => offer.status === "ACTIVE") && (
                          <Badge tone="warning">
                            <Clock3 size={12} /> {copy.offers}
                          </Badge>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <aside className="sourcing-offers">
            <SectionHeading title={copy.offers} description={copy.offersBody} />
            {activeOffers.length === 0 ? (
              <EmptyState
                compact
                title={copy.noOffers}
                body={copy.noOffersBody}
                icon={<Inbox size={22} />}
              />
            ) : (
              <ul className="offer-list">
                {activeOffers.map((offer) => {
                  const request = requestById.get(offer.book_request);
                  const expired = new Date(offer.expires_at).getTime() <= Date.now();
                  return (
                    <li key={offer.id} className={`offer-card ${expired ? "expired" : ""}`}>
                      <div className="offer-card-head">
                        <span className="offer-mark">
                          <PackageCheck size={18} />
                        </span>
                        <div>
                          <strong>{offer.book_edition_title ?? offer.title_snapshot}</strong>
                          <span>
                            {request ? `${copy.requests}: ${request.title}` : `#${offer.book_request}`}
                          </span>
                        </div>
                        <Badge tone={expired ? "muted" : "success"}>
                          {expired ? offerStatusLabel("EXPIRED", lang) : offerStatusLabel(offer.status, lang)}
                        </Badge>
                      </div>
                      <div className="offer-price">
                        <Money rial={offer.sale_price_rial} showToman />
                        <span>
                          {copy.quantity}: {formatNumber(offer.quantity_available, locale)}
                        </span>
                      </div>
                      <div className="offer-meta">
                        <span>
                          <Hourglass size={13} /> {copy.expireIn}:{" "}
                          {formatRelative(offer.expires_at, locale)}
                        </span>
                        <span>{formatDateTime(offer.expires_at, locale)}</span>
                      </div>
                      {offer.notes && <p className="small muted">{offer.notes}</p>}
                      <div className="offer-actions">
                        {expired ? (
                          <Badge tone="muted">{copy.offerExpired}</Badge>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() => {
                              setAcceptTarget(offer);
                              setAcceptError(null);
                            }}
                            icon={<ShoppingBag size={14} />}
                          >
                            {copy.accept}
                          </Button>
                        )}
                        <Link to="/account/orders" className="text-link small">
                          {copy.openOrders} <ArrowUpRight size={12} />
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <InlineNote tone="warn">{copy.trust}</InlineNote>
          </aside>
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={copy.formTitle}
        wide
        footer={
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>
              {t("action.cancel")}
            </Button>
            <Button loading={formBusy} onClick={() => void submitRequest()} icon={<Plus size={15} />}>
              {formBusy ? copy.submitting : copy.submit}
            </Button>
          </>
        }
      >
        <p className="modal-lede">{copy.formBody}</p>
        <div className="form-grid two">
          <TextField
            label={copy.titleLabel}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            error={fieldError(formError, "title")}
            required
          />
          <TextField
            label={copy.authorLabel}
            value={author}
            onChange={(event) => setAuthor(event.target.value)}
            error={fieldError(formError, "author")}
          />
          <TextField
            label={copy.isbnLabel}
            value={isbn}
            dir="ltr"
            onChange={(event) => setIsbn(event.target.value.replace(/[^0-9Xx-]/g, ""))}
            error={fieldError(formError, "isbn")}
          />
          <TextField
            label={copy.budgetLabel}
            value={budget}
            inputMode="numeric"
            dir="ltr"
            onChange={(event) => setBudget(event.target.value.replace(/[^\d]/g, ""))}
            error={fieldError(formError, "max_budget_rial")}
          />
        </div>
        <TextAreaField
          label={copy.editionLabel}
          value={editionNotes}
          onChange={(event) => setEditionNotes(event.target.value)}
          rows={3}
          maxLength={2000}
          error={fieldError(formError, "edition_notes")}
        />
        {formError && !formError.details && (
          <InlineNote tone="danger">{formError.message}</InlineNote>
        )}
        <InlineNote tone="info">{copy.requestHint}</InlineNote>
      </Modal>

      <Modal
        open={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        title={copy.cancelTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCancelTarget(null)}>
              {t("action.cancel")}
            </Button>
            <Button variant="danger" loading={cancelBusy} onClick={() => void submitCancel()}>
              {copy.cancelSubmit}
            </Button>
          </>
        }
      >
        <p className="modal-lede">{copy.cancelBody}</p>
        <TextAreaField
          label={copy.cancelReason}
          value={cancelReason}
          onChange={(event) => setCancelReason(event.target.value)}
          rows={3}
          maxLength={2000}
        />
        {cancelError && <InlineNote tone="danger">{cancelError}</InlineNote>}
      </Modal>

      <Modal
        open={acceptTarget !== null}
        onClose={() => setAcceptTarget(null)}
        title={copy.acceptTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAcceptTarget(null)}>
              {t("action.cancel")}
            </Button>
            <Button loading={acceptBusy} onClick={() => void submitAccept()} icon={<CheckCircle2 size={15} />}>
              {copy.acceptSubmit}
            </Button>
          </>
        }
      >
        <p className="modal-lede">{copy.acceptBody}</p>
        {acceptTarget && (
          <div className="accept-summary">
            <DataRow label={copy.acceptPrice}>
              <Money rial={acceptTarget.sale_price_rial} showToman />
            </DataRow>
            <DataRow label={copy.acceptQty}>
              {formatNumber(acceptTarget.quantity_available, locale)}
            </DataRow>
            <DataRow label={copy.acceptExpires}>
              {formatDateTime(acceptTarget.expires_at, locale)}
            </DataRow>
            <DataRow label={t("common.isbn")}>
              <span dir="ltr">{acceptTarget.book_edition_title ?? acceptTarget.title_snapshot}</span>
            </DataRow>
          </div>
        )}
        {acceptError && <InlineNote tone="danger" title={copy.acceptFailed}>{acceptError}</InlineNote>}
        <InlineNote tone="warn">{copy.trust}</InlineNote>
      </Modal>
    </div>
  );
}

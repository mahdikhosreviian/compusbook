import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BadgeCheck,
  Ban,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  CreditCard,
  ExternalLink,
  FileWarning,
  Handshake,
  Hourglass,
  KeyRound,
  LockKeyhole,
  MapPin,
  Package,
  RefreshCcw,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
  UserRound,
  Wallet,
  XCircle,
} from "lucide-react";
import { ApiError } from "../api/client";
import { disputesApi, ordersApi, refundsApi } from "../api/endpoints";
import type { Order } from "../api/types";
import { useAuth } from "../lib/auth";
import { useI18n } from "../lib/i18n";
import { useToast } from "../lib/toast";
import { useAsync, useDocumentTitle } from "../lib/useAsync";
import {
  formatCondition,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatOrderStatus,
  formatPaymentStatus,
} from "../lib/format";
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
  OrderStatusBadge,
  PageHeader,
  Pagination,
  SelectField,
  TextAreaField,
} from "../components/ui";
import { AccountNav } from "./AccountPages";

const STATUS_OPTIONS = [
  "AWAITING_PAYMENT",
  "PAID",
  "READY_FOR_HANDOVER",
  "COMPLETED",
  "CANCELLATION_REVIEW",
  "DISPUTED",
  "REFUND_PENDING",
  "REFUNDED",
  "CANCELLED",
  "EXPIRED",
] as const;

const DISPUTE_REASONS = ["FRAUD", "HIDDEN_DEFECT", "NON_DELIVERY", "BREACH", "OTHER"] as const;

function orderRole(order: Order, userId: number | undefined): "buyer" | "seller" | "staff" | "other" {
  if (!userId) return "other";
  if (order.buyer.id === userId) return "buyer";
  if (order.seller?.id === userId) return "seller";
  return "other";
}

export function OrdersPage() {
  const { t, lang, locale } = useI18n();
  const { user } = useAuth();
  const [tab, setTab] = useState<"all" | "buying" | "selling">("all");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  useDocumentTitle(t("nav.orders"));

  const state = useAsync(
    () =>
      ordersApi.list({
        page,
        page_size: 50,
        status: status || undefined,
      }),
    [page, status],
  );

  const copy = {
    fa: {
      eyebrow: "دفتر معاملات",
      title: "سفارش‌ها",
      lede: "خریدها و فروش‌های شما، با وضعیت واقعی سرور. سفارش‌های C2C پس از رزرو، مسیر پرداخت و تحویل حضوری را طی می‌کنند.",
      all: "همه",
      buying: "خریدهای من",
      selling: "فروش‌های من",
      filterStatus: "وضعیت",
      allStatuses: "همهٔ وضعیت‌ها",
      empty: "سفارشی در این نما نیست",
      emptyBody: "با تغییر نقش یا وضعیت دوباره بررسی کنید.",
      order: "سفارش",
      item: "کتاب",
      counterparty: "طرف مقابل",
      total: "مبلغ",
      created: "ثبت",
      open: "جزئیات",
      sellerNote: "سفارش‌های فروش پس از پرداخت تأییدشده برای تحویل حضوری آماده می‌شوند.",
      staffNote: "شما به‌عنوان مدیر همهٔ سفارش‌ها را می‌بینید.",
      roleBuyer: "خریدار",
      roleSeller: "فروشنده",
      noActions: "برای این وضعیت اقدام مستقیمی در API نیست؛ وضعیت را از همین فهرست پیگیری کنید.",
    },
    en: {
      eyebrow: "Transaction ledger",
      title: "Orders",
      lede: "Your purchases and sales with the real server status. C2C orders move through reservation, payment and in-person handover.",
      all: "All",
      buying: "My purchases",
      selling: "My sales",
      filterStatus: "Status",
      allStatuses: "All statuses",
      empty: "No order in this view",
      emptyBody: "Try another role or status filter.",
      order: "Order",
      item: "Book",
      counterparty: "Counterparty",
      total: "Amount",
      created: "Created",
      open: "Details",
      sellerNote: "Sale orders become ready for in-person handover after a verified payment.",
      staffNote: "As staff, you see every order.",
      roleBuyer: "Buyer",
      roleSeller: "Seller",
      noActions: "There is no direct API action for this state; track it from this list.",
    },
  }[lang];

  const rows = useMemo(() => {
    const all = state.data?.results ?? [];
    if (!user) return all;
    if (tab === "buying") return all.filter((order) => order.buyer.id === user.id);
    if (tab === "selling") return all.filter((order) => order.seller?.id === user.id);
    return all;
  }, [state.data, tab, user]);

  const countFor = (role: "buying" | "selling") => {
    if (!user || !state.data) return 0;
    return state.data.results.filter((order) =>
      role === "buying" ? order.buyer.id === user.id : order.seller?.id === user.id,
    ).length;
  };

  return (
    <div className="route-view container account-page">
      <div className="account-layout">
        <aside className="account-rail">
          <AccountNav active="orders" />
        </aside>
        <section className="account-main">
          <PageHeader
            eyebrow={copy.eyebrow}
            title={copy.title}
            description={copy.lede}
            actions={
              user?.is_staff ? <Badge tone="info">{copy.staffNote}</Badge> : undefined
            }
          />

          <div className="orders-toolbar">
            <div className="tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "all"}
                className={`tab ${tab === "all" ? "active" : ""}`}
                onClick={() => setTab("all")}
              >
                {copy.all}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "buying"}
                className={`tab ${tab === "buying" ? "active" : ""}`}
                onClick={() => setTab("buying")}
              >
                <ShoppingBag size={15} /> {copy.buying}
                <span className="tab-count">{formatNumber(countFor("buying"), locale)}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "selling"}
                className={`tab ${tab === "selling" ? "active" : ""}`}
                onClick={() => setTab("selling")}
              >
                <Store size={15} /> {copy.selling}
                <span className="tab-count">{formatNumber(countFor("selling"), locale)}</span>
              </button>
            </div>
            <label className="toolbar-select">
              <span>{copy.filterStatus}</span>
              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">{copy.allStatuses}</option>
                {STATUS_OPTIONS.map((entry) => (
                  <option key={entry} value={entry}>
                    {formatOrderStatus(entry, t)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {tab === "selling" && <InlineNote tone="info">{copy.sellerNote}</InlineNote>}

          {state.loading ? (
            <LoadingState rows={5} />
          ) : state.error ? (
            <ErrorState error={state.error} onRetry={state.reload} />
          ) : rows.length === 0 ? (
            <EmptyState
              title={copy.empty}
              body={copy.emptyBody}
              icon={<Package size={24} />}
              action={
                <Link to="/catalog" className="btn btn-secondary btn-sm">
                  {t("nav.catalog")} <ArrowUpRight size={14} />
                </Link>
              }
            />
          ) : (
            <>
              <ul className="order-list">
                {rows.map((order) => {
                  const role = orderRole(order, user?.id);
                  const other =
                    role === "seller" ? order.buyer : role === "buyer" ? order.seller : null;
                  return (
                    <li key={order.id} className="order-card">
                      <div className="order-card-top">
                        <div className="order-card-id">
                          <span className="mono small">{order.id}</span>
                          <span>{formatDateTime(order.created_at, locale)}</span>
                        </div>
                        <div className="order-card-badges">
                          {role !== "other" && (
                            <Badge tone={role === "buyer" ? "accent" : "info"}>
                              {role === "buyer" ? copy.roleBuyer : role === "seller" ? copy.roleSeller : ""}
                            </Badge>
                          )}
                          <Badge tone={order.kind === "SUPPLIED" ? "warning" : "neutral"}>
                            {order.kind}
                          </Badge>
                          <OrderStatusBadge
                            status={order.status}
                            label={formatOrderStatus(order.status, t)}
                          />
                        </div>
                      </div>
                      <div className="order-card-body">
                        <div className="order-card-item">
                          <span className="order-kind-icon">
                            {order.kind === "C2C" ? <Handshake size={20} /> : <Truck size={20} />}
                          </span>
                          <div>
                            <strong>{order.item.title_snapshot}</strong>
                            <span>
                              {order.item.quantity > 1
                                ? `${formatNumber(order.item.quantity, locale)} × `
                                : ""}
                              {formatMoney(order.item.unit_price_rial, locale, t("common.rial"))}
                            </span>
                            <span>
                              {order.delivery_method === "IN_PERSON"
                                ? lang === "fa"
                                  ? "تحویل حضوری"
                                  : "In-person handover"
                                : order.delivery_method}
                            </span>
                          </div>
                        </div>
                        <div className="order-card-party">
                          <span className="small muted">{copy.counterparty}</span>
                          <strong>
                            {other?.display_name ??
                              (order.kind === "SUPPLIED"
                                ? lang === "fa"
                                  ? "کمپس‌بوک"
                                  : "CampusBook"
                                : t("state.none"))}
                          </strong>
                          <Badge tone={order.payment_status === "VERIFIED" ? "success" : "muted"}>
                            {formatPaymentStatus(order.payment_status, t)}
                          </Badge>
                        </div>
                        <div className="order-card-total">
                          <span className="small muted">{copy.total}</span>
                          <Money rial={order.total_amount_rial} showToman />
                        </div>
                        <Link to={`/account/orders/${order.id}`} className="btn btn-secondary btn-sm">
                          {copy.open} <ArrowRightIcon />
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {state.data && (
                <Pagination page={page} count={state.data.count} pageSize={50} onChange={setPage} />
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function ArrowRightIcon() {
  const { dir } = useI18n();
  return dir === "rtl" ? <ArrowUpRight size={14} /> : <ArrowUpRight size={14} />;
}

export function OrderDetailPage() {
  const { id } = useParams();
  const { t, lang, locale } = useI18n();
  const { user } = useAuth();
  const toast = useToast();

  const [paymentBusy, setPaymentBusy] = useState(false);
  const [payment, setPayment] = useState<{ checkout_url: string; provider: string } | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmNote, setConfirmNote] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState<(typeof DISPUTE_REASONS)[number]>("HIDDEN_DEFECT");
  const [disputeDescription, setDisputeDescription] = useState("");
  const [disputeBusy, setDisputeBusy] = useState(false);
  const [disputeError, setDisputeError] = useState<string | null>(null);
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);

  const state = useAsync(() => ordersApi.detail(id ?? ""), [id]);
  useDocumentTitle(lang === "fa" ? "جزئیات سفارش" : "Order details");

  const copy = {
    fa: {
      back: "بازگشت به سفارش‌ها",
      summary: "خلاصهٔ سفارش",
      timeline: "مسیر سفارش",
      created: "ثبت سفارش",
      reserved: "رزرو نسخه",
      paymentStep: "پرداخت",
      handover: "آماده‌سازی تحویل",
      completed: "تأیید تحویل",
      cancelled: "لغو",
      refunded: "بازپرداخت",
      item: "کتاب سفارش",
      price: "قیمت نسخه",
      shipping: "هزینهٔ ارسال",
      total: "مبلغ کل",
      commission: "کمیسیون",
      commissionBody: "کارمزد و مبنای محاسبه دقیقاً همان چیزی است که سرور برگردانده است.",
      parties: "طرفین",
      buyer: "خریدار",
      seller: "فروشنده",
      contact: "اطلاعات تماس",
      contactLocked: "شماره‌های تماس فقط پس از پرداخت تأییدشده از سرور نمایش داده می‌شوند.",
      buyerPhone: "تلفن خریدار",
      sellerPhone: "تلفن فروشنده",
      delivery: "روش تحویل",
      inPerson: "حضوری",
      status: "وضعیت",
      paymentStatus: "وضعیت پرداخت",
      actions: "اقدام‌ها",
      pay: "آغاز پرداخت",
      paying: "در حال آغاز پرداخت…",
      payNote: "پس از آغاز، اگر درگاه لینک بدهد به آن هدایت می‌شوید. موفقیت پرداخت فقط از سرور تأیید می‌شود.",
      gateway: "لینک درگاه",
      openGateway: "باز کردن درگاه",
      cancel: "درخواست لغو",
      cancelTitle: "درخواست لغو سفارش",
      cancelBody: "برای سفارش در انتظار پرداخت، لغو فوری انجام می‌شود. برای سفارش پرداخت‌شده، درخواست برای بررسی مدیریت ثبت می‌شود.",
      cancelReason: "دلیل لغو",
      cancelSubmit: "ثبت درخواست",
      confirm: "تأیید تحویل",
      confirmTitle: "تأیید دریافت کتاب",
      confirmBody: "فقط وقتی نسخه را حضوری دریافت کرده‌اید تأیید کنید. این اقدام قابل بازگشت نیست و وضعیت تکمیل را ثبت می‌کند.",
      confirmNote: "توضیح (اختیاری)",
      confirmSubmit: "بله، تحویل گرفتم",
      dispute: "گشودن اختلاف",
      disputeTitle: "گشودن اختلاف",
      disputeBody: "اختلاف برای بررسی مدیریت ثبت می‌شود. اطلاعات دقیق و واقعی بنویسید.",
      disputeReason: "دلیل اختلاف",
      disputeDescription: "شرح",
      disputeSubmit: "ثبت اختلاف",
      refund: "درخواست بازپرداخت",
      refundTitle: "درخواست بازپرداخت",
      refundBody: "درخواست شما بررسی می‌شود. مبلغ خالی یعنی کل مبلغ باقی‌ماندهٔ قابل بازپرداخت.",
      refundAmount: "مبلغ (ریال، اختیاری)",
      refundReason: "دلیل",
      refundSubmit: "ثبت درخواست بازپرداخت",
      reasonFRAUD: "کلاهبرداری",
      reasonHIDDEN_DEFECT: "عیب پنهان",
      reasonNON_DELIVERY: "عدم تحویل",
      reasonBREACH: "نقض توافق",
      reasonOTHER: "دلیل دیگر",
      noActionsTitle: "اقدام مستقیمی برای این وضعیت نیست",
      noActionsSeller: "سفارش C2C به‌صورت خودکار رزرو می‌شود و پس از تأیید پرداخت برای تحویل آماده می‌شود. فروشنده در API فعلی اقدام پذیرش جداگانه ندارد.",
      noActionsBuyer: "وضعیت فعلی در انتظار اقدام طرف دیگر یا مدیریت است. از اعلان‌ها و همین صفحه پیگیری کنید.",
      noActionsStaff: "این سفارش را می‌توانید از پنل مدیریت بررسی کنید.",
      orderNotFound: "سفارش پیدا نشد",
      notParty: "این سفارش به حساب شما مربوط نیست.",
      paidAt: "زمان پرداخت تأییدشده",
      readyAt: "زمان آماده‌سازی",
      completedAt: "زمان تکمیل",
      cancelledAt: "زمان لغو",
      refundedAt: "زمان بازپرداخت",
      supplier: "تأمین از کمپس‌بوک",
      c2c: "دانشجو به دانشجو",
      copyId: "کپی شناسه",
      copied: "شناسه کپی شد",
      paymentDisabled: "اگر درگاه در این محیط غیرفعال باشد، خطای واقعی سرور نمایش داده می‌شود و سفارش دست‌نخورده می‌ماند.",
      noteSellerView: "شما فروشندهٔ این سفارش هستید.",
      noteBuyerView: "شما خریدار این سفارش هستید.",
      noteStaffView: "نمای مدیریت.",
      loadingPayment: "در حال دریافت وضعیت…",
      successPayment: "پرداخت شما از سرور تأیید شده است.",
      dangerZone: "مسیرهای استثنایی",
      dangerNote: "اختلاف و بازپرداخت مسیرهای واقعی دارند؛ در مواقع عادی از درخواست لغو استفاده کنید.",
    },
    en: {
      back: "Back to orders",
      summary: "Order summary",
      timeline: "Order journey",
      created: "Order created",
      reserved: "Copy reserved",
      paymentStep: "Payment",
      handover: "Handover preparation",
      completed: "Delivery confirmed",
      cancelled: "Cancelled",
      refunded: "Refunded",
      item: "Ordered book",
      price: "Copy price",
      shipping: "Shipping fee",
      total: "Total",
      commission: "Commission",
      commissionBody: "The fee and its basis are exactly what the server returned.",
      parties: "Parties",
      buyer: "Buyer",
      seller: "Seller",
      contact: "Contact details",
      contactLocked: "Contact numbers are only shown by the server after a verified payment.",
      buyerPhone: "Buyer phone",
      sellerPhone: "Seller phone",
      delivery: "Delivery method",
      inPerson: "In person",
      status: "Status",
      paymentStatus: "Payment status",
      actions: "Actions",
      pay: "Initiate payment",
      paying: "Starting payment…",
      payNote: "If the gateway returns a link you are sent there. Payment success is only confirmed by the server.",
      gateway: "Gateway link",
      openGateway: "Open gateway",
      cancel: "Request cancellation",
      cancelTitle: "Request order cancellation",
      cancelBody: "For an unpaid order, cancellation is immediate. For a paid order, a request is created for admin review.",
      cancelReason: "Cancellation reason",
      cancelSubmit: "Submit request",
      confirm: "Confirm delivery",
      confirmTitle: "Confirm you received the book",
      confirmBody: "Only confirm after receiving the copy in person. This cannot be undone and records completion.",
      confirmNote: "Note (optional)",
      confirmSubmit: "Yes, I received it",
      dispute: "Open a dispute",
      disputeTitle: "Open a dispute",
      disputeBody: "The dispute is recorded for admin review. Describe exactly what happened.",
      disputeReason: "Dispute reason",
      disputeDescription: "Description",
      disputeSubmit: "Submit dispute",
      refund: "Request refund",
      refundTitle: "Request a refund",
      refundBody: "Your request will be reviewed. An empty amount means the full remaining refundable amount.",
      refundAmount: "Amount (IRR, optional)",
      refundReason: "Reason",
      refundSubmit: "Submit refund request",
      reasonFRAUD: "Fraud",
      reasonHIDDEN_DEFECT: "Hidden defect",
      reasonNON_DELIVERY: "Non-delivery",
      reasonBREACH: "Agreement breach",
      reasonOTHER: "Other reason",
      noActionsTitle: "No direct action for this state",
      noActionsSeller: "C2C orders are reserved automatically and become ready after payment verification. The current API has no separate seller acceptance action.",
      noActionsBuyer: "The current state awaits the other party or an administrator. Track it from notifications and this page.",
      noActionsStaff: "You can review this order from the admin panel.",
      orderNotFound: "Order not found",
      notParty: "This order does not belong to your account.",
      paidAt: "Verified payment",
      readyAt: "Ready at",
      completedAt: "Completed at",
      cancelledAt: "Cancelled at",
      refundedAt: "Refunded at",
      supplier: "Supplied by CampusBook",
      c2c: "Student to student",
      copyId: "Copy order ID",
      copied: "Order ID copied",
      paymentDisabled: "If the gateway is disabled in this environment, the real server error is shown and the order remains untouched.",
      noteSellerView: "You are the seller of this order.",
      noteBuyerView: "You are the buyer of this order.",
      noteStaffView: "Administrative view.",
      loadingPayment: "Loading status…",
      successPayment: "Your payment has been verified by the server.",
      dangerZone: "Exceptional paths",
      dangerNote: "Disputes and refunds use real endpoints; for normal cases use the cancellation request.",
    },
  }[lang];

  if (state.loading) {
    return (
      <div className="route-view container">
        <LoadingState rows={6} />
      </div>
    );
  }

  if (state.error || !state.data) {
    return (
      <div className="route-view container">
        <ErrorState error={state.error} onRetry={state.reload} />
        <div className="center-actions">
          <Link to="/account/orders" className="btn btn-secondary btn-sm">
            {copy.back}
          </Link>
        </div>
      </div>
    );
  }

  const order = state.data;
  const role = orderRole(order, user?.id);
  if (!user || role === "other") {
    return (
      <div className="route-view container">
        <EmptyState
          title={copy.orderNotFound}
          body={copy.notParty}
          icon={<LockKeyhole size={22} />}
        />
      </div>
    );
  }

  const isBuyer = role === "buyer";
  const isSeller = role === "seller";
  const isPaid = order.payment_status === "VERIFIED" || order.payment_status === "LATE_SUCCESS";
  const canPay = isBuyer && order.status === "AWAITING_PAYMENT";
  const canCancel = ["AWAITING_PAYMENT", "PAID", "READY_FOR_HANDOVER"].includes(order.status);
  const canConfirm = isBuyer && ["PAID", "READY_FOR_HANDOVER"].includes(order.status);
  const canDispute = isBuyer && ["PAID", "READY_FOR_HANDOVER", "COMPLETED"].includes(order.status);
  const canRefund =
    isBuyer &&
    isPaid &&
    ["PAID", "READY_FOR_HANDOVER", "COMPLETED", "DISPUTED"].includes(order.status);
  const showContact = Boolean(order.seller_phone || order.buyer_phone);
  const hasActions = canPay || canCancel || canConfirm || canDispute || canRefund;

  const timeline = [
    {
      label: copy.created,
      time: order.created_at,
      state: "done" as const,
    },
    {
      label: copy.paymentStep,
      time: order.paid_at,
      state: isPaid || order.refunded_at ? ("done" as const) : order.status === "AWAITING_PAYMENT" ? ("current" as const) : ("pending" as const),
    },
    {
      label: copy.handover,
      time: order.ready_for_handover_at,
      state: order.ready_for_handover_at
        ? ("done" as const)
        : order.status === "PAID"
          ? ("current" as const)
          : ("pending" as const),
    },
    {
      label: copy.completed,
      time: order.completed_at,
      state: order.completed_at
        ? ("done" as const)
        : order.status === "READY_FOR_HANDOVER"
          ? ("current" as const)
          : ("pending" as const),
    },
  ];

  const runPayment = async () => {
    setPaymentBusy(true);
    setPaymentError(null);
    setPayment(null);
    try {
      const result = await ordersApi.initiatePayment(order.id);
      setPayment({ checkout_url: result.checkout_url, provider: result.provider });
      toast.push(lang === "fa" ? "پرداخت آغاز شد؛ وضعیت را از سرور پیگیری کنید." : "Payment initiated; track its status from the server.", "info");
    } catch (caught) {
      setPaymentError(caught instanceof ApiError ? caught.message : t("state.errorBody"));
    } finally {
      setPaymentBusy(false);
    }
  };

  const submitCancel = async () => {
    if (!cancelReason.trim()) {
      setCancelError(lang === "fa" ? "دلیل لغو را بنویسید." : "Enter a cancellation reason.");
      return;
    }
    setCancelBusy(true);
    setCancelError(null);
    try {
      await ordersApi.cancelRequest(order.id, cancelReason.trim());
      toast.push(
        order.status === "AWAITING_PAYMENT"
          ? lang === "fa"
            ? "سفارش لغو شد."
            : "Order cancelled."
          : lang === "fa"
            ? "درخواست لغو ثبت شد."
            : "Cancellation request submitted.",
        "success",
      );
      setCancelOpen(false);
      setCancelReason("");
      state.reload();
    } catch (caught) {
      setCancelError(caught instanceof ApiError ? caught.message : t("state.errorBody"));
    } finally {
      setCancelBusy(false);
    }
  };

  const submitConfirm = async () => {
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      await ordersApi.confirmDelivery(order.id, confirmNote.trim());
      toast.push(lang === "fa" ? "تحویل تأیید شد." : "Delivery confirmed.", "success");
      setConfirmOpen(false);
      setConfirmNote("");
      state.reload();
    } catch (caught) {
      setConfirmError(caught instanceof ApiError ? caught.message : t("state.errorBody"));
    } finally {
      setConfirmBusy(false);
    }
  };

  const submitDispute = async () => {
    if (!disputeDescription.trim()) {
      setDisputeError(lang === "fa" ? "شرح اختلاف را بنویسید." : "Describe the dispute.");
      return;
    }
    setDisputeBusy(true);
    setDisputeError(null);
    try {
      await disputesApi.create(order.id, {
        reason: disputeReason,
        description: disputeDescription.trim(),
      });
      toast.push(lang === "fa" ? "اختلاف ثبت شد." : "Dispute submitted.", "success");
      setDisputeOpen(false);
      setDisputeDescription("");
      state.reload();
    } catch (caught) {
      setDisputeError(caught instanceof ApiError ? caught.message : t("state.errorBody"));
    } finally {
      setDisputeBusy(false);
    }
  };

  const submitRefund = async () => {
    if (!refundReason.trim()) {
      setRefundError(lang === "fa" ? "دلیل بازپرداخت را بنویسید." : "Enter a refund reason.");
      return;
    }
    setRefundBusy(true);
    setRefundError(null);
    try {
      await refundsApi.request(order.id, {
        amount_rial: refundAmount ? Number(refundAmount) : null,
        reason: refundReason.trim(),
      });
      toast.push(lang === "fa" ? "درخواست بازپرداخت ثبت شد." : "Refund request submitted.", "success");
      setRefundOpen(false);
      setRefundReason("");
      setRefundAmount("");
      state.reload();
    } catch (caught) {
      setRefundError(caught instanceof ApiError ? caught.message : t("state.errorBody"));
    } finally {
      setRefundBusy(false);
    }
  };

  const statusBanner = () => {
    if (order.status === "CANCELLED")
      return { tone: "muted" as const, icon: <Ban size={18} />, text: formatOrderStatus(order.status, t) };
    if (order.status === "REFUNDED")
      return { tone: "muted" as const, icon: <RefreshCcw size={18} />, text: formatOrderStatus(order.status, t) };
    if (order.status === "DISPUTED")
      return { tone: "danger" as const, icon: <AlertTriangle size={18} />, text: formatOrderStatus(order.status, t) };
    if (isPaid)
      return { tone: "success" as const, icon: <ShieldCheck size={18} />, text: copy.successPayment };
    return { tone: "warning" as const, icon: <Clock3 size={18} />, text: formatOrderStatus(order.status, t) };
  };
  const banner = statusBanner();

  return (
    <div className="route-view container order-detail-page">
      <nav className="breadcrumb">
        <Link to="/account/orders">{copy.back}</Link>
        <span>/</span>
        <span className="mono">{order.id.slice(0, 8)}…</span>
      </nav>

      <PageHeader
        eyebrow={isBuyer ? copy.noteBuyerView : isSeller ? copy.noteSellerView : copy.noteStaffView}
        title={`${t("nav.orders")} · ${order.item.title_snapshot}`}
        description={formatDateTime(order.created_at, locale)}
        actions={
          <div className="order-detail-actions">
            <OrderStatusBadge status={order.status} label={formatOrderStatus(order.status, t)} />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                void navigator.clipboard?.writeText(order.id);
                toast.push(copy.copied, "success");
              }}
              title={copy.copyId}
            >
              <KeyRound size={14} /> {copy.copyId}
            </button>
          </div>
        }
      />

      <div className={`order-banner order-banner-${banner.tone}`}>
        {banner.icon}
        <div>
          <strong>{formatOrderStatus(order.status, t)}</strong>
          <span>{banner.text}</span>
        </div>
        <span className="order-banner-id mono">{order.id}</span>
      </div>

      <div className="order-detail-grid">
        <section className="order-summary-card">
          <div className="info-card-head">
            <Package size={18} />
            <h2>{copy.summary}</h2>
          </div>
          <div className="order-summary-item">
            <span className="order-summary-badge">
              {order.kind === "C2C" ? <Handshake size={22} /> : <Truck size={22} />}
            </span>
            <div>
              <strong>{order.item.title_snapshot}</strong>
              <span>{order.kind === "C2C" ? copy.c2c : copy.supplier}</span>
              <span>
                {copy.delivery}: {order.delivery_method === "IN_PERSON" ? copy.inPerson : order.delivery_method}
              </span>
            </div>
          </div>
          <DataRow label={copy.price}>{formatMoney(order.item_price_rial, locale, t("common.rial"))}</DataRow>
          <DataRow label={copy.shipping}>
            {order.shipping_fee_rial > 0
              ? formatMoney(order.shipping_fee_rial, locale, t("common.rial"))
              : t("state.none")}
          </DataRow>
          <DataRow label={t("common.condition")}>{formatCondition("GOOD", t) && order.kind}</DataRow>
          <div className="order-total-row">
            <span>{copy.total}</span>
            <Money rial={order.total_amount_rial} showToman />
          </div>
          {order.commission && (
            <div className="commission-block">
              <div className="info-card-head">
                <CircleDollarSign size={16} />
                <h3>{copy.commission}</h3>
              </div>
              <DataRow label="rate (bps)">{formatNumber(order.commission.rate_bps, locale)}</DataRow>
              <DataRow label="base">{formatMoney(order.commission.base_rial, locale, t("common.rial"))}</DataRow>
              <DataRow label="amount">{formatMoney(order.commission.amount_rial, locale, t("common.rial"))}</DataRow>
              <p className="small muted">{order.commission.policy_note || copy.commissionBody}</p>
            </div>
          )}
          <div className="order-summary-badges">
            <Badge tone={isPaid ? "success" : "muted"}>
              {copy.paymentStatus}: {formatPaymentStatus(order.payment_status, t)}
            </Badge>
            {order.paid_at && <span className="small muted">{copy.paidAt}: {formatDateTime(order.paid_at, locale)}</span>}
            {order.ready_for_handover_at && (
              <span className="small muted">{copy.readyAt}: {formatDateTime(order.ready_for_handover_at, locale)}</span>
            )}
            {order.completed_at && (
              <span className="small muted">{copy.completedAt}: {formatDateTime(order.completed_at, locale)}</span>
            )}
            {order.cancelled_at && (
              <span className="small muted">{copy.cancelledAt}: {formatDateTime(order.cancelled_at, locale)}</span>
            )}
            {order.refunded_at && (
              <span className="small muted">{copy.refundedAt}: {formatDateTime(order.refunded_at, locale)}</span>
            )}
          </div>
        </section>

        <section className="order-timeline-card">
          <div className="info-card-head">
            <Hourglass size={18} />
            <h2>{copy.timeline}</h2>
          </div>
          <ol className="order-timeline">
            {timeline.map((step) => (
              <li key={step.label} className={`timeline-step ${step.state}`}>
                <span className="timeline-dot">
                  {step.state === "done" ? <CheckCircle2 size={15} /> : step.state === "current" ? <Clock3 size={15} /> : null}
                </span>
                <div>
                  <strong>{step.label}</strong>
                  <span>{step.time ? formatDateTime(step.time, locale) : t("state.none")}</span>
                </div>
              </li>
            ))}
            {order.cancelled_at && (
              <li className="timeline-step danger done">
                <span className="timeline-dot"><XCircle size={15} /></span>
                <div>
                  <strong>{copy.cancelled}</strong>
                  <span>{formatDateTime(order.cancelled_at, locale)}</span>
                </div>
              </li>
            )}
            {order.refunded_at && (
              <li className="timeline-step muted done">
                <span className="timeline-dot"><RefreshCcw size={15} /></span>
                <div>
                  <strong>{copy.refunded}</strong>
                  <span>{formatDateTime(order.refunded_at, locale)}</span>
                </div>
              </li>
            )}
          </ol>
        </section>

        <section className="order-parties-card">
          <div className="info-card-head">
            <UserRound size={18} />
            <h2>{copy.parties}</h2>
          </div>
          <div className="party-row">
            <span className={`party-avatar ${order.buyer.id === user.id ? "me" : ""}`}>
              {order.buyer.display_name.slice(0, 1)}
            </span>
            <div>
              <span className="small muted">{copy.buyer}</span>
              <strong>{order.buyer.display_name}</strong>
              {order.buyer.is_verified_student && (
                <span className="small success-text"><BadgeCheck size={12} /> {t("common.verifiedSeller")}</span>
              )}
            </div>
          </div>
          {order.seller && (
            <div className="party-row">
              <span className="party-avatar">{order.seller.display_name.slice(0, 1)}</span>
              <div>
                <span className="small muted">{copy.seller}</span>
                <strong>{order.seller.display_name}</strong>
                {order.seller.is_verified_student && (
                  <span className="small success-text"><BadgeCheck size={12} /> {t("common.verifiedSeller")}</span>
                )}
              </div>
            </div>
          )}
          <div className="contact-block">
            <h3><LockKeyhole size={14} /> {copy.contact}</h3>
            {showContact ? (
              <>
                {order.buyer_phone && (
                  <DataRow label={copy.buyerPhone}>
                    <a href={`tel:${order.buyer_phone}`} dir="ltr">{order.buyer_phone}</a>
                  </DataRow>
                )}
                {order.seller_phone && (
                  <DataRow label={copy.sellerPhone}>
                    <a href={`tel:${order.seller_phone}`} dir="ltr">{order.seller_phone}</a>
                  </DataRow>
                )}
              </>
            ) : (
              <p className="small muted">{copy.contactLocked}</p>
            )}
          </div>
        </section>

        <section className="order-actions-card">
          <div className="info-card-head">
            <Wallet size={18} />
            <h2>{copy.actions}</h2>
          </div>

          {canPay && (
            <div className="action-panel action-panel-pay">
              <p>{copy.payNote}</p>
              {paymentError && (
                <InlineNote tone="danger" title={copy.paymentDisabled}>
                  {paymentError}
                </InlineNote>
              )}
              {payment && (
                <div className="payment-launch">
                  <Badge tone="info">{copy.gateway}: {payment.provider}</Badge>
                  {payment.checkout_url && (
                    <a href={payment.checkout_url} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                      {copy.openGateway} <ExternalLink size={14} />
                    </a>
                  )}
                </div>
              )}
              <Button onClick={() => void runPayment()} loading={paymentBusy} icon={<CreditCard size={16} />}>
                {paymentBusy ? copy.paying : copy.pay}
              </Button>
            </div>
          )}

          {canConfirm && (
            <div className="action-panel">
              <p>{copy.confirmBody}</p>
              <Button variant="primary" onClick={() => setConfirmOpen(true)} icon={<Handshake size={16} />}>
                {copy.confirm}
              </Button>
            </div>
          )}

          {canCancel && (
            <div className="action-panel">
              <Button variant="secondary" onClick={() => setCancelOpen(true)} icon={<Ban size={16} />}>
                {copy.cancel}
              </Button>
            </div>
          )}

          {(canDispute || canRefund) && (
            <div className="action-panel danger-zone">
              <h3><FileWarning size={15} /> {copy.dangerZone}</h3>
              <p className="small muted">{copy.dangerNote}</p>
              <div className="inline-actions">
                {canRefund && (
                  <Button variant="secondary" size="sm" onClick={() => setRefundOpen(true)} icon={<RefreshCcw size={15} />}>
                    {copy.refund}
                  </Button>
                )}
                {canDispute && (
                  <Button variant="danger" size="sm" onClick={() => setDisputeOpen(true)} icon={<AlertTriangle size={15} />}>
                    {copy.dispute}
                  </Button>
                )}
              </div>
            </div>
          )}

          {!hasActions && (
            <div className="no-actions">
              <Badge tone="muted">{copy.noActionsTitle}</Badge>
              <p className="small muted">
                {isSeller ? copy.noActionsSeller : isBuyer ? copy.noActionsBuyer : copy.noActionsStaff}
              </p>
            </div>
          )}
        </section>
      </div>

      <div className="order-detail-foot">
        <Link to="/account/orders" className="btn btn-ghost btn-sm">
          <ArrowLeft size={14} /> {copy.back}
        </Link>
        <Link to="/support" className="text-link">
          <MapPin size={14} /> {t("nav.support")} <ArrowUpRight size={13} />
        </Link>
      </div>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={copy.cancelTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCancelOpen(false)}>{t("action.cancel")}</Button>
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
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={copy.confirmTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>{t("action.cancel")}</Button>
            <Button loading={confirmBusy} onClick={() => void submitConfirm()} icon={<CheckCircle2 size={16} />}>
              {copy.confirmSubmit}
            </Button>
          </>
        }
      >
        <p className="modal-lede">{copy.confirmBody}</p>
        <TextAreaField
          label={copy.confirmNote}
          value={confirmNote}
          onChange={(event) => setConfirmNote(event.target.value)}
          rows={2}
          maxLength={2000}
        />
        {confirmError && <InlineNote tone="danger">{confirmError}</InlineNote>}
      </Modal>

      <Modal
        open={disputeOpen}
        onClose={() => setDisputeOpen(false)}
        title={copy.disputeTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDisputeOpen(false)}>{t("action.cancel")}</Button>
            <Button variant="danger" loading={disputeBusy} onClick={() => void submitDispute()}>
              {copy.disputeSubmit}
            </Button>
          </>
        }
      >
        <p className="modal-lede">{copy.disputeBody}</p>
        <SelectField
          label={copy.disputeReason}
          value={disputeReason}
          onChange={(event) => setDisputeReason(event.target.value as (typeof DISPUTE_REASONS)[number])}
        >
          {DISPUTE_REASONS.map((reason) => (
            <option key={reason} value={reason}>
              {copy[`reason${reason}` as keyof typeof copy] as string}
            </option>
          ))}
        </SelectField>
        <TextAreaField
          label={copy.disputeDescription}
          value={disputeDescription}
          onChange={(event) => setDisputeDescription(event.target.value)}
          rows={4}
          maxLength={2000}
        />
        {disputeError && <InlineNote tone="danger">{disputeError}</InlineNote>}
      </Modal>

      <Modal
        open={refundOpen}
        onClose={() => setRefundOpen(false)}
        title={copy.refundTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRefundOpen(false)}>{t("action.cancel")}</Button>
            <Button loading={refundBusy} onClick={() => void submitRefund()}>
              {copy.refundSubmit}
            </Button>
          </>
        }
      >
        <p className="modal-lede">{copy.refundBody}</p>
        <TextAreaField
          label={copy.refundReason}
          value={refundReason}
          onChange={(event) => setRefundReason(event.target.value)}
          rows={3}
          maxLength={2000}
        />
        <div className="field">
          <label htmlFor="refund-amount">{copy.refundAmount}</label>
          <input
            id="refund-amount"
            className="input"
            inputMode="numeric"
            dir="ltr"
            value={refundAmount}
            onChange={(event) => setRefundAmount(event.target.value.replace(/[^\d]/g, ""))}
          />
        </div>
        {refundError && <InlineNote tone="danger">{refundError}</InlineNote>}
      </Modal>
    </div>
  );
}



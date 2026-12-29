import { useState, type ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import {
  Activity,
  ArrowUpRight,
  BadgeCheck,
  Ban,
  BarChart3,
  BookOpen,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FileCheck2,
  Flag,
  Gauge,
  Layers,
  LayoutDashboard,
  ListChecks,
  LockKeyhole,
  Package,
  RefreshCcw,
  ScrollText,
  Search,
  Settings,
  ShieldAlert,
  Store,
  Users,
  XCircle,
} from "lucide-react";
import { ApiError } from "../api/client";
import {
  adminApi,
  ordersApi,
} from "../api/endpoints";
import type {
  AdminAnalytics,
  AdminCancellation,
  AdminListing,
  AdminListingReport,
  AdminPayment,
  AdminUser,
  AdminVerification,
  Dispute,
  Refund,
} from "../api/types";
import { useAuth } from "../lib/auth";
import { useI18n } from "../lib/i18n";
import { useToast } from "../lib/toast";
import { useAsync, useDocumentTitle } from "../lib/useAsync";
import {
  formatCondition,
  formatDateTime,
  formatListingStatus,
  formatMoney,
  formatNumber,
  formatOrderStatus,
  formatPaymentStatus,
  formatVerification,
} from "../lib/format";
import {
  Badge,
  Button,
  DataRow,
  EmptyState,
  ErrorState,
  InlineNote,
  ListingStatusBadge,
  LoadingState,
  Modal,
  Money,
  OrderStatusBadge,
  PageHeader,
  Pagination,
  Stat,
  TextAreaField,
} from "../components/ui";

type AdminNavItem = {
  to: string;
  label: string;
  icon: ReactNode;
  badge?: number;
};

export function AdminShell({
  active,
  children,
  queues,
}: {
  active: string;
  children: ReactNode;
  queues?: AdminAnalytics["queues"];
}) {
  const { t, lang } = useI18n();
  const nav: AdminNavItem[] = [
    {
      to: "/admin",
      label: lang === "fa" ? "نمای کلی" : "Overview",
      icon: <LayoutDashboard size={16} />,
    },
    {
      to: "/admin/verifications",
      label: lang === "fa" ? "تأیید دانشجویی" : "Verifications",
      icon: <FileCheck2 size={16} />,
      badge: queues?.pending_verifications,
    },
    {
      to: "/admin/cancellations",
      label: lang === "fa" ? "درخواست‌های لغو" : "Cancellations",
      icon: <Ban size={16} />,
      badge: queues?.pending_cancellations,
    },
    {
      to: "/admin/refunds",
      label: lang === "fa" ? "بازپرداخت‌ها" : "Refunds",
      icon: <RefreshCcw size={16} />,
      badge: queues?.pending_refunds,
    },
    {
      to: "/admin/disputes",
      label: lang === "fa" ? "اختلاف‌ها" : "Disputes",
      icon: <ShieldAlert size={16} />,
      badge: queues?.open_disputes,
    },
    {
      to: "/admin/reports",
      label: lang === "fa" ? "گزارش آگهی" : "Listing reports",
      icon: <Flag size={16} />,
      badge: queues?.open_listing_reports,
    },
    {
      to: "/admin/listings",
      label: lang === "fa" ? "آگهی‌ها" : "Listings",
      icon: <Layers size={16} />,
    },
    {
      to: "/admin/payments",
      label: lang === "fa" ? "پرداخت‌ها" : "Payments",
      icon: <CreditCard size={16} />,
    },
    {
      to: "/admin/orders",
      label: lang === "fa" ? "سفارش‌ها" : "Orders",
      icon: <Package size={16} />,
    },
    {
      to: "/admin/users",
      label: lang === "fa" ? "کاربران" : "Users",
      icon: <Users size={16} />,
    },
    {
      to: "/admin/catalog",
      label: lang === "fa" ? "کاتالوگ" : "Catalog",
      icon: <BookOpen size={16} />,
    },
    {
      to: "/admin/sourcing",
      label: lang === "fa" ? "تأمین کتاب" : "Sourcing",
      icon: <Store size={16} />,
    },
    {
      to: "/admin/settings",
      label: lang === "fa" ? "تنظیمات" : "Settings",
      icon: <Settings size={16} />,
    },
    {
      to: "/admin/audit",
      label: lang === "fa" ? "گزارش ممیزی" : "Audit log",
      icon: <ScrollText size={16} />,
    },
  ];

  return (
    <div className="route-view container admin-page">
      <div className="admin-shell">
        <aside className="admin-rail">
          <div className="admin-rail-head">
            <span className="admin-mark">
              <Gauge size={18} />
            </span>
            <div>
              <strong>CampusBook</strong>
              <span>{lang === "fa" ? "کنسول مدیریت" : "Admin console"}</span>
            </div>
          </div>
          <nav className="admin-nav" aria-label={t("nav.admin")}>
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/admin"}
                className={`admin-nav-link ${active === item.to ? "active" : ""}`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="admin-nav-badge">{formatNumber(item.badge, "en-US")}</span>
                )}
              </NavLink>
            ))}
          </nav>
          <div className="admin-rail-foot">
            <LockKeyhole size={14} />
            <span>
              {lang === "fa"
                ? "همهٔ اقدامات حساس در گزارش ممیزی ثبت می‌شوند."
                : "Every sensitive action is written to the audit log."}
            </span>
          </div>
        </aside>
        <section className="admin-main">{children}</section>
      </div>
    </div>
  );
}

const REFUND_STATUS_TONE: Record<string, "warning" | "success" | "danger" | "muted" | "info"> = {
  REQUESTED: "warning",
  ADMIN_APPROVED: "info",
  ADMIN_REJECTED: "danger",
  PROCESSING: "warning",
  COMPLETED: "success",
  FAILED: "danger",
  CANCELLED: "muted",
};

const DISPUTE_TONE: Record<string, "warning" | "success" | "danger" | "muted" | "info"> = {
  OPEN: "warning",
  UNDER_REVIEW: "info",
  RESOLVED_BUYER: "success",
  RESOLVED_SELLER: "success",
  REJECTED: "muted",
  CLOSED: "muted",
};

const REPORT_TONE: Record<string, "warning" | "success" | "muted"> = {
  OPEN: "warning",
  REVIEWED: "success",
  DISMISSED: "muted",
};

function QueueCard({
  to,
  label,
  count,
  icon,
  tone,
}: {
  to: string;
  label: string;
  count: number;
  icon: ReactNode;
  tone: "accent" | "warn" | "danger" | "info";
}) {
  return (
    <Link to={to} className={`queue-card queue-${tone}`}>
      <span className="queue-icon">{icon}</span>
      <div>
        <span>{label}</span>
        <strong>{formatNumber(count, "en-US")}</strong>
      </div>
      <ArrowUpRight size={16} />
    </Link>
  );
}

export function AdminDashboardPage() {
  const { lang, locale } = useI18n();
  const state = useAsync(() => adminApi.analytics(), []);
  useDocumentTitle(lang === "fa" ? "مدیریت" : "Admin");

  const copy = {
    fa: {
      eyebrow: "اتاق وضعیت بازار",
      title: "نمای کلی مدیریت",
      lede: "شاخص‌ها، صف‌های بررسی و وضعیت مالی؛ همه مستقیماً از endpoint تحلیلی سرور.",
      generated: "تولید گزارش",
      users: "کاربران",
      activeUsers: "فعال",
      verified: "دانشجوی تأییدشده",
      books: "کتاب‌ها",
      editions: "نسخه‌ها",
      listings: "آگهی‌ها",
      activeListings: "فعال",
      reserved: "رزرو",
      sold: "فروخته",
      removed: "حذف‌شده",
      openReports: "گزارش باز",
      orders: "سفارش‌ها",
      paid: "پرداخت‌شده",
      completed: "تکمیل‌شده",
      cancelled: "لغو‌شده",
      disputed: "اختلاف",
      refundPending: "بازپرداخت در انتظار",
      refunded: "بازپرداخت‌شده",
      gmv: "GMV پرداخت‌شده",
      commission: "کمیسیون ثبت‌شده",
      refundsCompleted: "بازپرداخت تکمیل‌شده",
      net: "خالص پرداخت‌شده",
      queues: "صف‌های بررسی",
      queueBody: "با کلیک روی هر صف، فهرست واقعی همان بخش باز می‌شود.",
      verifications: "تأیید در انتظار",
      cancellations: "لغو در انتظار",
      disputesQueue: "اختلاف باز",
      reportsQueue: "گزارش آگهی باز",
      refundsQueue: "بازپرداخت در انتظار",
      market: "ترکیب بازار",
      marketBody: "نسبت‌ها از شمارش واقعی آگهی‌ها محاسبه شده‌اند؛ نمودار تزئینی نیست.",
      orderPulse: "نبض سفارش‌ها",
      orderPulseBody: "تعداد سفارش در هر وضعیت تجمیعی.",
      quick: "مسیرهای سریع",
      quickBody: "بخش‌های عملیاتی با دسترسی نقش مدیریت.",
      reviewVerifications: "بررسی مدارک",
      reviewCancellations: "بررسی لغوها",
      reviewDisputes: "رسیدگی به اختلاف",
      audit: "گزارش ممیزی",
      noData: "تحلیلی در دسترس نیست",
      disabledPayments: "درگاه پرداخت در این محیط ممکن است غیرفعال باشد؛ هیچ موفقیتی در رابط ساخته نمی‌شود.",
      sensitiveNote: "اقدامات مالی و تغییر وضعیت کاربر حساس‌اند و در audit ثبت می‌شوند.",
      staff: "مدیر",
    },
    en: {
      eyebrow: "Market control room",
      title: "Admin overview",
      lede: "Metrics, review queues and financial state straight from the server analytics endpoint.",
      generated: "Report generated",
      users: "Users",
      activeUsers: "Active",
      verified: "Verified students",
      books: "Books",
      editions: "Editions",
      listings: "Listings",
      activeListings: "Active",
      reserved: "Reserved",
      sold: "Sold",
      removed: "Removed",
      openReports: "Open reports",
      orders: "Orders",
      paid: "Paid",
      completed: "Completed",
      cancelled: "Cancelled",
      disputed: "Disputed",
      refundPending: "Refund pending",
      refunded: "Refunded",
      gmv: "Paid GMV",
      commission: "Recorded commission",
      refundsCompleted: "Completed refunds",
      net: "Net paid",
      queues: "Review queues",
      queueBody: "Each queue opens the real records for that section.",
      verifications: "Pending verifications",
      cancellations: "Pending cancellations",
      disputesQueue: "Open disputes",
      reportsQueue: "Open listing reports",
      refundsQueue: "Pending refunds",
      market: "Market mix",
      marketBody: "Ratios are computed from real listing counts; this is not a decorative chart.",
      orderPulse: "Order pulse",
      orderPulseBody: "Order counts per aggregate state.",
      quick: "Shortcuts",
      quickBody: "Operational sections behind the admin role.",
      reviewVerifications: "Review documents",
      reviewCancellations: "Review cancellations",
      reviewDisputes: "Resolve disputes",
      audit: "Audit log",
      noData: "No analytics available",
      disabledPayments: "The payment provider may be disabled in this environment; the interface never invents success.",
      sensitiveNote: "Financial actions and user status changes are sensitive and audit-logged.",
      staff: "Staff",
    },
  }[lang];

  if (state.loading) {
    return (
      <AdminShell active="/admin">
        <LoadingState rows={6} />
      </AdminShell>
    );
  }
  if (state.error || !state.data) {
    return (
      <AdminShell active="/admin">
        <ErrorState error={state.error} onRetry={state.reload} />
      </AdminShell>
    );
  }

  const data = state.data;
  const listingMax = Math.max(1, data.listings.total);
  const mix = [
    { label: copy.activeListings, value: data.listings.active, tone: "success" },
    { label: copy.reserved, value: data.listings.reserved, tone: "warn" },
    { label: copy.sold, value: data.listings.sold, tone: "accent" },
    { label: copy.removed, value: data.listings.removed, tone: "danger" },
  ];
  const orderPulse = [
    { label: copy.paid, value: data.orders.paid, tone: "success" },
    { label: copy.completed, value: data.orders.completed, tone: "accent" },
    { label: copy.cancelled, value: data.orders.cancelled, tone: "muted" },
    { label: copy.disputed, value: data.orders.disputed, tone: "danger" },
    { label: copy.refundPending, value: data.orders.refund_pending, tone: "warn" },
    { label: copy.refunded, value: data.orders.refunded, tone: "muted" },
  ];
  const orderMax = Math.max(1, ...orderPulse.map((entry) => entry.value));

  return (
    <AdminShell active="/admin" queues={data.queues}>
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.lede}
        actions={
          <span className="admin-generated">
            {copy.generated}: {formatDateTime(data.generated_at, locale)}
          </span>
        }
      />

      <div className="admin-kpis">
        <Stat
          label={copy.users}
          value={formatNumber(data.users.total, locale)}
          hint={`${formatNumber(data.users.active, locale)} ${copy.activeUsers} · ${formatNumber(data.users.verified_students, locale)} ${copy.verified}`}
        />
        <Stat
          label={copy.books}
          value={formatNumber(data.catalog.books, locale)}
          hint={`${formatNumber(data.catalog.editions, locale)} ${copy.editions}`}
        />
        <Stat
          label={copy.listings}
          value={formatNumber(data.listings.total, locale)}
          hint={`${formatNumber(data.listings.active, locale)} ${copy.activeListings} · ${formatNumber(data.listings.open_reports, locale)} ${copy.openReports}`}
          tone="warn"
        />
        <Stat
          label={copy.orders}
          value={formatNumber(data.orders.total, locale)}
          hint={`${formatNumber(data.orders.completed, locale)} ${copy.completed}`}
          tone="accent"
        />
      </div>

      <div className="admin-finance-strip">
        <div>
          <span>{copy.gmv}</span>
          <strong>
            <Money rial={data.orders.gmv_rial} showToman />
          </strong>
        </div>
        <div>
          <span>{copy.commission}</span>
          <strong>
            <Money rial={data.orders.commission_rial} showToman />
          </strong>
        </div>
        <div>
          <span>{copy.refundsCompleted}</span>
          <strong>
            <Money rial={data.orders.refunds_completed_rial} showToman />
          </strong>
        </div>
        <div className="highlight">
          <span>{copy.net}</span>
          <strong>
            <Money rial={data.orders.net_paid_rial} showToman />
          </strong>
        </div>
      </div>

      <div className="admin-dashboard-grid">
        <section className="admin-panel">
          <div className="admin-panel-head">
            <div className="info-card-head">
              <ListChecks size={18} />
              <h2>{copy.queues}</h2>
            </div>
          </div>
          <p className="small muted">{copy.queueBody}</p>
          <div className="queue-grid">
            <QueueCard
              to="/admin/verifications?status=PENDING"
              label={copy.verifications}
              count={data.queues.pending_verifications}
              icon={<FileCheck2 size={19} />}
              tone="warn"
            />
            <QueueCard
              to="/admin/cancellations?status=PENDING"
              label={copy.cancellations}
              count={data.queues.pending_cancellations}
              icon={<Ban size={19} />}
              tone="warn"
            />
            <QueueCard
              to="/admin/disputes?status=OPEN"
              label={copy.disputesQueue}
              count={data.queues.open_disputes}
              icon={<ShieldAlert size={19} />}
              tone="danger"
            />
            <QueueCard
              to="/admin/reports?status=OPEN"
              label={copy.reportsQueue}
              count={data.queues.open_listing_reports}
              icon={<Flag size={19} />}
              tone="danger"
            />
            <QueueCard
              to="/admin/refunds?status=REQUESTED"
              label={copy.refundsQueue}
              count={data.queues.pending_refunds}
              icon={<RefreshCcw size={19} />}
              tone="info"
            />
          </div>
          <InlineNote tone="warn">{copy.sensitiveNote}</InlineNote>
        </section>

        <section className="admin-panel">
          <div className="admin-panel-head">
            <div className="info-card-head">
              <BarChart3 size={18} />
              <h2>{copy.market}</h2>
            </div>
          </div>
          <p className="small muted">{copy.marketBody}</p>
          <ul className="meter-list">
            {mix.map((entry) => (
              <li key={entry.label}>
                <span className={`meter-dot tone-${entry.tone}`} />
                <span className="meter-label">{entry.label}</span>
                <span className="meter-track">
                  <span
                    className={`meter-fill tone-${entry.tone}`}
                    style={{ width: `${Math.round((entry.value / listingMax) * 100)}%` }}
                  />
                </span>
                <strong>{formatNumber(entry.value, locale)}</strong>
              </li>
            ))}
          </ul>
          <div className="admin-panel-subhead">
            <Activity size={15} />
            <h3>{copy.orderPulse}</h3>
          </div>
          <p className="small muted">{copy.orderPulseBody}</p>
          <ul className="meter-list compact">
            {orderPulse.map((entry) => (
              <li key={entry.label}>
                <span className={`meter-dot tone-${entry.tone}`} />
                <span className="meter-label">{entry.label}</span>
                <span className="meter-track">
                  <span
                    className={`meter-fill tone-${entry.tone}`}
                    style={{ width: `${Math.round((entry.value / orderMax) * 100)}%` }}
                  />
                </span>
                <strong>{formatNumber(entry.value, locale)}</strong>
              </li>
            ))}
          </ul>
        </section>

        <section className="admin-panel admin-quick-panel">
          <div className="info-card-head">
            <ArrowUpRight size={18} />
            <h2>{copy.quick}</h2>
          </div>
          <p className="small muted">{copy.quickBody}</p>
          <div className="admin-quick-links">
            <Link to="/admin/verifications?status=PENDING">
              <FileCheck2 size={16} /> {copy.reviewVerifications} <ArrowUpRight size={13} />
            </Link>
            <Link to="/admin/cancellations?status=PENDING">
              <Ban size={16} /> {copy.reviewCancellations} <ArrowUpRight size={13} />
            </Link>
            <Link to="/admin/disputes?status=OPEN">
              <ShieldAlert size={16} /> {copy.reviewDisputes} <ArrowUpRight size={13} />
            </Link>
            <Link to="/admin/audit">
              <ScrollText size={16} /> {copy.audit} <ArrowUpRight size={13} />
            </Link>
          </div>
          <InlineNote tone="info">{copy.disabledPayments}</InlineNote>
        </section>
      </div>
    </AdminShell>
  );
}

type ReviewTarget =
  | { kind: "verification"; row: AdminVerification }
  | { kind: "cancellation"; row: AdminCancellation }
  | { kind: "refund"; row: Refund }
  | { kind: "dispute"; row: Dispute }
  | { kind: "report"; row: AdminListingReport }
  | { kind: "listing"; row: AdminListing; action: "REMOVE" | "RESTORE" }
  | { kind: "user"; row: AdminUser; action: "SUSPEND" | "REACTIVATE" }
  | { kind: "payment"; row: AdminPayment };

export function AdminVerificationsPage() {
  const { t, lang, locale } = useI18n();
  const toast = useToast();
  const [status, setStatus] = useState("PENDING");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<AdminVerification | null>(null);
  const [decision, setDecision] = useState<"APPROVE" | "REJECT">("APPROVE");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [docBusy, setDocBusy] = useState<number | null>(null);

  useDocumentTitle(lang === "fa" ? "تأیید دانشجویی" : "Verifications");

  const state = useAsync(
    () =>
      adminApi.verifications({
        page,
        page_size: 50,
        status: status || undefined,
        search: search || undefined,
      }),
    [page, status, search],
  );

  const copy = {
    fa: {
      eyebrow: "صف هویت",
      title: "تأیید دانشجویی",
      lede: "مدارک دانشجویی را بررسی کنید. تصویر مدرک فقط برای نقش مدیریت از سرور جریان می‌یابد.",
      status: "وضعیت",
      all: "همه",
      pending: "در انتظار",
      approved: "تأییدشده",
      rejected: "ردشده",
      search: "جست‌وجوی نام، شماره یا موبایل",
      applicant: "متقاضی",
      university: "دانشگاه",
      studentNumber: "شماره دانشجویی",
      submitted: "ارسال",
      document: "مدرک",
      viewDoc: "دیدن مدرک",
      reviewing: "در حال دریافت…",
      note: "توضیح متقاضی",
      adminNote: "یادداشت مدیریت",
      actions: "بررسی",
      empty: "درخواستی در این وضعیت نیست",
      emptyBody: "صف بررسی خالی است یا فیلتر را تغییر دهید.",
      reviewTitle: "بررسی درخواست تأیید",
      decision: "تصمیم",
      approve: "تأیید",
      reject: "رد",
      reviewNote: "یادداشت / دلیل",
      reviewNotePlaceholder: "دلیل تصمیم را برای متقاضی و audit بنویسید…",
      submit: "ثبت تصمیم",
      submittedResult: "تصمیم ثبت شد.",
      requiredNote: "برای رد، دلیل را وارد کنید.",
      docError: "دریافت مدرک ممکن نشد.",
    },
    en: {
      eyebrow: "Identity queue",
      title: "Student verifications",
      lede: "Review student documents. The document stream is available to the admin role only.",
      status: "Status",
      all: "All",
      pending: "Pending",
      approved: "Approved",
      rejected: "Rejected",
      search: "Search name, number or phone",
      applicant: "Applicant",
      university: "University",
      studentNumber: "Student number",
      submitted: "Submitted",
      document: "Document",
      viewDoc: "View document",
      reviewing: "Fetching…",
      note: "Applicant note",
      adminNote: "Admin note",
      actions: "Review",
      empty: "No request in this state",
      emptyBody: "The queue is empty or the filter is too narrow.",
      reviewTitle: "Review verification request",
      decision: "Decision",
      approve: "Approve",
      reject: "Reject",
      reviewNote: "Note / reason",
      reviewNotePlaceholder: "Write the decision reason for the applicant and audit log…",
      submit: "Record decision",
      submittedResult: "Decision recorded.",
      requiredNote: "Enter a reason when rejecting.",
      docError: "Could not fetch the document.",
    },
  }[lang];

  const openReview = (row: AdminVerification) => {
    setTarget(row);
    setDecision("APPROVE");
    setNote("");
    setActionError(null);
  };

  const viewDocument = async (row: AdminVerification) => {
    setDocBusy(row.id);
    try {
      const blob = await adminApi.verificationDocument(row.id);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (caught) {
      toast.push(caught instanceof ApiError ? caught.message : copy.docError, "error");
    } finally {
      setDocBusy(null);
    }
  };

  const submit = async () => {
    if (!target) return;
    if (decision === "REJECT" && !note.trim()) {
      setActionError(copy.requiredNote);
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await adminApi.reviewVerification(target.id, decision, note.trim());
      toast.push(copy.submittedResult, "success");
      setTarget(null);
      state.reload();
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : t("state.errorBody"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminShell active="/admin/verifications">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />
      <div className="admin-toolbar">
        <label className="toolbar-select">
          <span>{copy.status}</span>
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">{copy.all}</option>
            <option value="PENDING">{copy.pending}</option>
            <option value="APPROVED">{copy.approved}</option>
            <option value="REJECTED">{copy.rejected}</option>
          </select>
        </label>
        <label className="admin-search">
          <Search size={15} />
          <input
            type="search"
            value={search}
            placeholder={copy.search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>
      </div>

      {state.loading ? (
        <LoadingState rows={5} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : (state.data?.results.length ?? 0) === 0 ? (
        <EmptyState title={copy.empty} body={copy.emptyBody} icon={<FileCheck2 size={24} />} />
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>{copy.applicant}</th>
                  <th>{copy.university}</th>
                  <th>{copy.studentNumber}</th>
                  <th>{copy.status}</th>
                  <th>{copy.submitted}</th>
                  <th>{copy.document}</th>
                  <th>{copy.actions}</th>
                </tr>
              </thead>
              <tbody>
                {state.data?.results.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.full_name}</strong>
                      <span className="small muted" dir="ltr">
                        {row.phone}
                      </span>
                      {row.note && <span className="small muted">{row.note}</span>}
                    </td>
                    <td>{row.university || "—"}</td>
                    <td>
                      <span dir="ltr">{row.student_number || "—"}</span>
                    </td>
                    <td>
                      <Badge
                        tone={
                          row.status === "PENDING"
                            ? "warning"
                            : row.status === "APPROVED"
                              ? "success"
                              : "danger"
                        }
                      >
                        {row.status === "PENDING"
                          ? copy.pending
                          : row.status === "APPROVED"
                            ? copy.approved
                            : copy.rejected}
                      </Badge>
                      {row.admin_note && <span className="small muted">{row.admin_note}</span>}
                    </td>
                    <td>
                      <span className="small">{formatDateTime(row.submitted_at, locale)}</span>
                      {row.reviewed_at && (
                        <span className="small muted">
                          {formatDateTime(row.reviewed_at, locale)}
                        </span>
                      )}
                    </td>
                    <td>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={docBusy === row.id}
                        onClick={() => void viewDocument(row)}
                        icon={<ExternalLink size={13} />}
                      >
                        {copy.viewDoc}
                      </Button>
                    </td>
                    <td>
                      {row.status === "PENDING" ? (
                        <Button size="sm" onClick={() => openReview(row)}>
                          {copy.actions}
                        </Button>
                      ) : (
                        <span className="small muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.data && (
            <Pagination page={page} count={state.data.count} pageSize={50} onChange={setPage} />
          )}
        </>
      )}

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title={copy.reviewTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setTarget(null)}>
              {t("action.cancel")}
            </Button>
            <Button
              variant={decision === "REJECT" ? "danger" : "primary"}
              loading={busy}
              onClick={() => void submit()}
            >
              {copy.submit}
            </Button>
          </>
        }
      >
        {target && (
          <div className="stack-form">
            <DataRow label={copy.applicant}>{target.full_name}</DataRow>
            <DataRow label={copy.university}>{target.university || "—"}</DataRow>
            <DataRow label={copy.note}>{target.note || t("state.none")}</DataRow>
            <div className="review-toggle">
              <button
                type="button"
                className={`review-choice ${decision === "APPROVE" ? "active approve" : ""}`}
                onClick={() => setDecision("APPROVE")}
              >
                <CheckCircle2 size={16} /> {copy.approve}
              </button>
              <button
                type="button"
                className={`review-choice ${decision === "REJECT" ? "active reject" : ""}`}
                onClick={() => setDecision("REJECT")}
              >
                <XCircle size={16} /> {copy.reject}
              </button>
            </div>
            <TextAreaField
              label={copy.reviewNote}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={2000}
              placeholder={copy.reviewNotePlaceholder}
              required={decision === "REJECT"}
            />
            {actionError && <InlineNote tone="danger">{actionError}</InlineNote>}
            <InlineNote tone="info">
              {lang === "fa"
                ? "تصمیم شما به‌صورت اعلان و تغییر وضعیت پروفایل در سرور ثبت می‌شود."
                : "Your decision is recorded server-side as a profile status change and notification."}
            </InlineNote>
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}

export function AdminCancellationsPage() {
  const { t, lang, locale } = useI18n();
  const toast = useToast();
  const [status, setStatus] = useState("PENDING");
  const [target, setTarget] = useState<AdminCancellation | null>(null);
  const [decision, setDecision] = useState<"APPROVE" | "REJECT">("APPROVE");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useDocumentTitle(lang === "fa" ? "درخواست‌های لغو" : "Cancellations");

  const state = useAsync(
    () => adminApi.cancellations(status ? { status } : undefined),
    [status],
  );

  const copy = {
    fa: {
      eyebrow: "کنترل سفارش",
      title: "درخواست‌های لغو",
      lede: "لغو سفارش‌های پرداخت‌شده نیاز به تصمیم مدیریت دارد. تأیید، مسیر بازپرداخت را آغاز می‌کند.",
      status: "وضعیت",
      all: "همه",
      pending: "در انتظار",
      approved: "تأییدشده",
      rejected: "ردشده",
      order: "سفارش",
      requester: "درخواست‌دهنده",
      reason: "دلیل",
      previous: "وضعیت قبلی",
      created: "ثبت",
      actions: "تصمیم",
      empty: "درخواستی در این وضعیت نیست",
      emptyBody: "درخواست‌های لغو پس از اقدام خریدار یا فروشنده اینجا ظاهر می‌شوند.",
      titleModal: "تصمیم دربارهٔ درخواست لغو",
      approve: "تأیید لغو",
      reject: "رد درخواست",
      note: "یادداشت / دلیل تصمیم",
      submit: "ثبت تصمیم",
      done: "تصمیم لغو ثبت شد.",
      rejectNote: "برای رد درخواست، دلیل را بنویسید.",
      consequence: "تأیید لغو برای سفارش پرداخت‌شده، بازپرداخت را در مسیر مالی قرار می‌دهد.",
      audit: "این تصمیم در گزارش ممیزی ثبت می‌شود.",
    },
    en: {
      eyebrow: "Order control",
      title: "Cancellation requests",
      lede: "Cancelling paid orders requires an admin decision. Approval starts the refund path.",
      status: "Status",
      all: "All",
      pending: "Pending",
      approved: "Approved",
      rejected: "Rejected",
      order: "Order",
      requester: "Requested by",
      reason: "Reason",
      previous: "Previous status",
      created: "Created",
      actions: "Decision",
      empty: "No request in this state",
      emptyBody: "Cancellation requests appear after a buyer or seller submits one.",
      titleModal: "Decide the cancellation request",
      approve: "Approve cancellation",
      reject: "Reject request",
      note: "Note / decision reason",
      submit: "Record decision",
      done: "Cancellation decision recorded.",
      rejectNote: "Write a reason when rejecting the request.",
      consequence: "Approving a paid order's cancellation moves it into the refund path.",
      audit: "This decision is written to the audit log.",
    },
  }[lang];

  const openReview = (row: AdminCancellation) => {
    setTarget(row);
    setDecision("APPROVE");
    setNote("");
    setActionError(null);
  };

  const submit = async () => {
    if (!target) return;
    if (decision === "REJECT" && !note.trim()) {
      setActionError(copy.rejectNote);
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await adminApi.decideCancellation(target.id, decision, note.trim());
      toast.push(copy.done, "success");
      setTarget(null);
      state.reload();
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : t("state.errorBody"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminShell active="/admin/cancellations">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />
      <div className="admin-toolbar">
        <label className="toolbar-select">
          <span>{copy.status}</span>
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">{copy.all}</option>
            <option value="PENDING">{copy.pending}</option>
            <option value="APPROVED">{copy.approved}</option>
            <option value="REJECTED">{copy.rejected}</option>
          </select>
        </label>
      </div>

      {state.loading ? (
        <LoadingState rows={5} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : (state.data?.results.length ?? 0) === 0 ? (
        <EmptyState title={copy.empty} body={copy.emptyBody} icon={<Ban size={24} />} />
      ) : (
        <div className="admin-table-wrap">
          <table className="data-table admin-table">
            <thead>
              <tr>
                <th>{copy.order}</th>
                <th>{copy.requester}</th>
                <th>{copy.reason}</th>
                <th>{copy.previous}</th>
                <th>{copy.status}</th>
                <th>{copy.created}</th>
                <th>{copy.actions}</th>
              </tr>
            </thead>
            <tbody>
              {state.data?.results.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link to={`/account/orders/${row.order_id}`} className="text-link mono small">
                      {row.order_id.slice(0, 8)}…
                    </Link>
                  </td>
                  <td>
                    <strong>{row.requested_by.display_name}</strong>
                  </td>
                  <td className="cell-wide">{row.reason}</td>
                  <td>
                    <OrderStatusBadge
                      status={row.previous_order_status}
                      label={formatOrderStatus(row.previous_order_status, t)}
                    />
                  </td>
                  <td>
                    <Badge
                      tone={
                        row.status === "PENDING"
                          ? "warning"
                          : row.status === "APPROVED"
                            ? "success"
                            : "danger"
                      }
                    >
                      {row.status === "PENDING"
                        ? copy.pending
                        : row.status === "APPROVED"
                          ? copy.approved
                          : copy.rejected}
                    </Badge>
                    {row.decision_reason && (
                      <span className="small muted">{row.decision_reason}</span>
                    )}
                  </td>
                  <td>
                    <span className="small">{formatDateTime(row.created_at, locale)}</span>
                  </td>
                  <td>
                    {row.status === "PENDING" ? (
                      <Button size="sm" onClick={() => openReview(row)}>
                        {copy.actions}
                      </Button>
                    ) : (
                      <span className="small muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title={copy.titleModal}
        footer={
          <>
            <Button variant="ghost" onClick={() => setTarget(null)}>
              {t("action.cancel")}
            </Button>
            <Button
              variant={decision === "REJECT" ? "danger" : "primary"}
              loading={busy}
              onClick={() => void submit()}
            >
              {copy.submit}
            </Button>
          </>
        }
      >
        {target && (
          <div className="stack-form">
            <DataRow label={copy.order}>
              <Link to={`/account/orders/${target.order_id}`} className="text-link mono">
                {target.order_id}
              </Link>
            </DataRow>
            <DataRow label={copy.reason}>{target.reason}</DataRow>
            <div className="review-toggle">
              <button
                type="button"
                className={`review-choice ${decision === "APPROVE" ? "active approve" : ""}`}
                onClick={() => setDecision("APPROVE")}
              >
                <CheckCircle2 size={16} /> {copy.approve}
              </button>
              <button
                type="button"
                className={`review-choice ${decision === "REJECT" ? "active reject" : ""}`}
                onClick={() => setDecision("REJECT")}
              >
                <XCircle size={16} /> {copy.reject}
              </button>
            </div>
            <TextAreaField
              label={copy.note}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={2000}
              required={decision === "REJECT"}
            />
            {actionError && <InlineNote tone="danger">{actionError}</InlineNote>}
            <InlineNote tone="warn">{copy.consequence}</InlineNote>
            <InlineNote tone="info">{copy.audit}</InlineNote>
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}

export function AdminRefundsPage() {
  const { t, lang, locale } = useI18n();
  const toast = useToast();
  const [status, setStatus] = useState("REQUESTED");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<Refund | null>(null);
  const [decision, setDecision] = useState<"APPROVE" | "REJECT">("APPROVE");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [processBusy, setProcessBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useDocumentTitle(lang === "fa" ? "بازپرداخت‌ها" : "Refunds");

  const state = useAsync(
    () =>
      adminApi.refunds({
        page,
        page_size: 50,
        status: status || undefined,
      }),
    [page, status],
  );

  const copy = {
    fa: {
      eyebrow: "مالی و بازگشت وجه",
      title: "بازپرداخت‌ها",
      lede: "درخواست‌های بازپرداخت، تصمیم مدیریت و پردازش ارائه‌دهنده. هیچ بازپرداختی از سمت رابط «تکمیل‌شده» فرض نمی‌شود.",
      status: "وضعیت",
      all: "همه",
      requested: "درخواست‌شده",
      approved: "تأیید مدیریت",
      processing: "در حال پردازش",
      completed: "تکمیل‌شده",
      failed: "ناموفق",
      order: "سفارش",
      amount: "مبلغ",
      origin: "منشأ",
      reason: "دلیل",
      method: "روش",
      created: "ثبت",
      actions: "اقدام",
      empty: "بازپرداختی در این وضعیت نیست",
      emptyBody: "درخواست‌های بازپرداخت پس از اقدام خریدار یا تأیید لغو/اختلاف اینجا می‌آیند.",
      decide: "تصمیم",
      process: "پردازش بازپرداخت",
      processConfirm: "پردازش بازپرداخت تأییدشده",
      processBody: "پردازش به ارائه‌دهندهٔ پرداخت وصل می‌شود. اگر ارائه‌دهنده در دسترس نباشد، خطای واقعی نمایش داده می‌شود و وضعیت تغییر جعلی نمی‌کند.",
      processSubmit: "شروع پردازش",
      processDone: "درخواست پردازش ثبت شد؛ وضعیت نهایی را از سرور بخوانید.",
      titleModal: "تصمیم بازپرداخت",
      approve: "تأیید بازپرداخت",
      reject: "رد درخواست",
      note: "یادداشت / دلیل",
      submit: "ثبت تصمیم",
      done: "تصمیم بازپرداخت ثبت شد.",
      rejectNote: "برای رد، دلیل را بنویسید.",
      providerNote: "وضعیت ارائه‌دهنده و پردازش مالی فقط از سرور خوانده می‌شود.",
      statusDisplay: "وضعیت ثبت‌شده",
      methodDisplay: "روش بازپرداخت",
      failedReason: "علت شکست",
      decisionNote: "یادداشت تصمیم",
      processed: "زمان پردازش",
    },
    en: {
      eyebrow: "Finance & money return",
      title: "Refunds",
      lede: "Refund requests, admin decisions and provider processing. The interface never assumes a refund completed.",
      status: "Status",
      all: "All",
      requested: "Requested",
      approved: "Admin approved",
      processing: "Processing",
      completed: "Completed",
      failed: "Failed",
      order: "Order",
      amount: "Amount",
      origin: "Origin",
      reason: "Reason",
      method: "Method",
      created: "Created",
      actions: "Action",
      empty: "No refund in this state",
      emptyBody: "Refunds appear after a buyer request or an approved cancellation/dispute.",
      decide: "Decide",
      process: "Process refund",
      processConfirm: "Process approved refund",
      processBody: "Processing contacts the payment provider. If the provider is unavailable, the real error is shown and no status is faked.",
      processSubmit: "Start processing",
      processDone: "Processing requested; read the final status from the server.",
      titleModal: "Refund decision",
      approve: "Approve refund",
      reject: "Reject request",
      note: "Note / reason",
      submit: "Record decision",
      done: "Refund decision recorded.",
      rejectNote: "Write a reason when rejecting.",
      providerNote: "Provider status and financial processing are read from the server only.",
      statusDisplay: "Recorded status",
      methodDisplay: "Refund method",
      failedReason: "Failure reason",
      decisionNote: "Decision note",
      processed: "Processed at",
    },
  }[lang];

  const openDecision = (row: Refund) => {
    setTarget(row);
    setDecision("APPROVE");
    setNote("");
    setActionError(null);
  };

  const submitDecision = async () => {
    if (!target) return;
    if (decision === "REJECT" && !note.trim()) {
      setActionError(copy.rejectNote);
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await adminApi.decideRefund(target.id, decision, note.trim());
      toast.push(copy.done, "success");
      setTarget(null);
      state.reload();
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : t("state.errorBody"));
    } finally {
      setBusy(false);
    }
  };

  const processRefund = async (row: Refund) => {
    setProcessBusy(row.id);
    try {
      await adminApi.processRefund(row.id);
      toast.push(copy.processDone, "success");
      state.reload();
    } catch (caught) {
      toast.push(
        caught instanceof ApiError ? caught.message : t("state.errorBody"),
        "error",
      );
    } finally {
      setProcessBusy(null);
    }
  };

  return (
    <AdminShell active="/admin/refunds">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />
      <div className="admin-toolbar">
        <label className="toolbar-select">
          <span>{copy.status}</span>
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">{copy.all}</option>
            <option value="REQUESTED">{copy.requested}</option>
            <option value="ADMIN_APPROVED">{copy.approved}</option>
            <option value="PROCESSING">{copy.processing}</option>
            <option value="COMPLETED">{copy.completed}</option>
            <option value="FAILED">{copy.failed}</option>
            <option value="ADMIN_REJECTED">{copy.reject}</option>
          </select>
        </label>
        <InlineNote tone="info">{copy.providerNote}</InlineNote>
      </div>

      {state.loading ? (
        <LoadingState rows={5} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : (state.data?.results.length ?? 0) === 0 ? (
        <EmptyState title={copy.empty} body={copy.emptyBody} icon={<RefreshCcw size={24} />} />
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>{copy.order}</th>
                  <th>{copy.amount}</th>
                  <th>{copy.origin}</th>
                  <th>{copy.reason}</th>
                  <th>{copy.status}</th>
                  <th>{copy.created}</th>
                  <th>{copy.actions}</th>
                </tr>
              </thead>
              <tbody>
                {state.data?.results.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Link to={`/account/orders/${row.order_id}`} className="text-link mono small">
                        {row.order_id.slice(0, 8)}…
                      </Link>
                      <span className="small muted mono">{row.id.slice(0, 8)}…</span>
                    </td>
                    <td>
                      <Money rial={row.amount_rial} showToman />
                    </td>
                    <td>
                      <Badge tone="neutral">{row.origin}</Badge>
                    </td>
                    <td className="cell-wide">
                      {row.reason}
                      {row.decision_note && (
                        <span className="small muted">{row.decision_note}</span>
                      )}
                      {row.failure_reason && (
                        <span className="small danger-text">
                          {copy.failedReason}: {row.failure_reason}
                        </span>
                      )}
                    </td>
                    <td>
                      <Badge tone={REFUND_STATUS_TONE[row.status] ?? "neutral"}>
                        {row.status_display}
                      </Badge>
                      <span className="small muted">{row.method_display}</span>
                      {row.processed_at && (
                        <span className="small muted">
                          {copy.processed}: {formatDateTime(row.processed_at, locale)}
                        </span>
                      )}
                    </td>
                    <td>
                      <span className="small">{formatDateTime(row.created_at, locale)}</span>
                    </td>
                    <td>
                      <div className="inline-actions">
                        {row.status === "REQUESTED" && (
                          <Button size="sm" onClick={() => openDecision(row)}>
                            {copy.decide}
                          </Button>
                        )}
                        {row.status === "ADMIN_APPROVED" && (
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={processBusy === row.id}
                            onClick={() => void processRefund(row)}
                          >
                            {copy.process}
                          </Button>
                        )}
                        {row.status !== "REQUESTED" && row.status !== "ADMIN_APPROVED" && (
                          <span className="small muted">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.data && (
            <Pagination page={page} count={state.data.count} pageSize={50} onChange={setPage} />
          )}
        </>
      )}

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title={copy.titleModal}
        footer={
          <>
            <Button variant="ghost" onClick={() => setTarget(null)}>
              {t("action.cancel")}
            </Button>
            <Button
              variant={decision === "REJECT" ? "danger" : "primary"}
              loading={busy}
              onClick={() => void submitDecision()}
            >
              {copy.submit}
            </Button>
          </>
        }
      >
        {target && (
          <div className="stack-form">
            <DataRow label={copy.amount}>
              <Money rial={target.amount_rial} showToman />
            </DataRow>
            <DataRow label={copy.reason}>{target.reason}</DataRow>
            <div className="review-toggle">
              <button
                type="button"
                className={`review-choice ${decision === "APPROVE" ? "active approve" : ""}`}
                onClick={() => setDecision("APPROVE")}
              >
                <CheckCircle2 size={16} /> {copy.approve}
              </button>
              <button
                type="button"
                className={`review-choice ${decision === "REJECT" ? "active reject" : ""}`}
                onClick={() => setDecision("REJECT")}
              >
                <XCircle size={16} /> {copy.reject}
              </button>
            </div>
            <TextAreaField
              label={copy.note}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={4000}
              required={decision === "REJECT"}
            />
            {actionError && <InlineNote tone="danger">{actionError}</InlineNote>}
            <InlineNote tone="warn">{copy.providerNote}</InlineNote>
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}

export function AdminDisputesPage() {
  const { t, lang, locale } = useI18n();
  const toast = useToast();
  const [status, setStatus] = useState("OPEN");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<Dispute | null>(null);
  const [decision, setDecision] = useState<"BUYER" | "SELLER" | "REJECT" | "CLOSE">("BUYER");
  const [note, setNote] = useState("");
  const [refund, setRefund] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useDocumentTitle(lang === "fa" ? "اختلاف‌ها" : "Disputes");

  const state = useAsync(
    () =>
      adminApi.disputes({
        page,
        page_size: 50,
        status: status || undefined,
      }),
    [page, status],
  );

  const copy = {
    fa: {
      eyebrow: "رسیدگی",
      title: "اختلاف‌ها",
      lede: "اختلاف‌های سفارش را با یادداشت روشن و تصمیم ثبت‌شده بررسی کنید. بازپرداخت کامل فقط با تصمیم به نفع خریدار ممکن است.",
      status: "وضعیت",
      all: "همه",
      open: "باز",
      review: "در بررسی",
      resolvedBuyer: "به نفع خریدار",
      resolvedSeller: "به نفع فروشنده",
      rejected: "ردشده",
      closed: "بسته",
      order: "سفارش",
      openedBy: "بازکننده",
      reason: "دلیل",
      description: "شرح",
      created: "ثبت",
      actions: "رسیدگی",
      empty: "اختلافی در این وضعیت نیست",
      emptyBody: "اختلاف‌ها از صفحهٔ سفارش خریدار/فروشنده باز می‌شوند.",
      titleModal: "تصمیم اختلاف",
      decision: "تصمیم",
      buyer: "به نفع خریدار",
      seller: "به نفع فروشنده",
      reject: "رد اختلاف",
      close: "بستن بدون تصمیم",
      note: "یادداشت تصمیم",
      notePlaceholder: "مبنای تصمیم و اقدام انجام‌شده را بنویسید…",
      issueRefund: "صدور بازپرداخت کامل برای خریدار",
      issueRefundHint: "این گزینه فقط با تصمیم «به نفع خریدار» مجاز است و بازپرداخت واقعی را آغاز می‌کند.",
      submit: "ثبت تصمیم",
      done: "تصمیم اختلاف ثبت شد.",
      noteRequired: "یادداشت تصمیم الزامی است.",
      timeline: "اقدام‌های ثبت‌شده",
      noActions: "اقدامی ثبت نشده است",
    },
    en: {
      eyebrow: "Adjudication",
      title: "Disputes",
      lede: "Review order disputes with a clear note and recorded decision. A full refund is only possible with a buyer-favourable decision.",
      status: "Status",
      all: "All",
      open: "Open",
      review: "Under review",
      resolvedBuyer: "For buyer",
      resolvedSeller: "For seller",
      rejected: "Rejected",
      closed: "Closed",
      order: "Order",
      openedBy: "Opened by",
      reason: "Reason",
      description: "Description",
      created: "Created",
      actions: "Resolve",
      empty: "No dispute in this state",
      emptyBody: "Disputes are opened from the buyer/seller order page.",
      titleModal: "Dispute decision",
      decision: "Decision",
      buyer: "For buyer",
      seller: "For seller",
      reject: "Reject dispute",
      close: "Close without decision",
      note: "Decision note",
      notePlaceholder: "Explain the basis for the decision and the action taken…",
      issueRefund: "Issue a full refund to the buyer",
      issueRefundHint: "Allowed only with a buyer-favourable decision; it starts a real refund.",
      submit: "Record decision",
      done: "Dispute decision recorded.",
      noteRequired: "A decision note is required.",
      timeline: "Recorded actions",
      noActions: "No actions recorded",
    },
  }[lang];

  const openResolve = (row: Dispute) => {
    setTarget(row);
    setDecision("BUYER");
    setNote("");
    setRefund(false);
    setActionError(null);
  };

  const submit = async () => {
    if (!target) return;
    if (!note.trim()) {
      setActionError(copy.noteRequired);
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await adminApi.resolveDispute(target.id, {
        decision,
        note: note.trim(),
        issue_full_refund: decision === "BUYER" ? refund : false,
      });
      toast.push(copy.done, "success");
      setTarget(null);
      state.reload();
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : t("state.errorBody"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminShell active="/admin/disputes">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />
      <div className="admin-toolbar">
        <label className="toolbar-select">
          <span>{copy.status}</span>
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">{copy.all}</option>
            <option value="OPEN">{copy.open}</option>
            <option value="UNDER_REVIEW">{copy.review}</option>
            <option value="RESOLVED_BUYER">{copy.resolvedBuyer}</option>
            <option value="RESOLVED_SELLER">{copy.resolvedSeller}</option>
            <option value="REJECTED">{copy.rejected}</option>
            <option value="CLOSED">{copy.closed}</option>
          </select>
        </label>
      </div>

      {state.loading ? (
        <LoadingState rows={5} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : (state.data?.results.length ?? 0) === 0 ? (
        <EmptyState title={copy.empty} body={copy.emptyBody} icon={<ShieldAlert size={24} />} />
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>{copy.order}</th>
                  <th>{copy.openedBy}</th>
                  <th>{copy.reason}</th>
                  <th>{copy.description}</th>
                  <th>{copy.status}</th>
                  <th>{copy.created}</th>
                  <th>{copy.actions}</th>
                </tr>
              </thead>
              <tbody>
                {state.data?.results.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Link to={`/account/orders/${row.order_id}`} className="text-link mono small">
                        {row.order_id.slice(0, 8)}…
                      </Link>
                    </td>
                    <td>
                      <strong>{row.opened_by.display_name}</strong>
                      {row.opened_by.is_verified_student && (
                        <Badge tone="success">
                          <BadgeCheck size={11} /> {t("common.verifiedSeller")}
                        </Badge>
                      )}
                    </td>
                    <td>
                      <Badge tone="danger">{row.reason}</Badge>
                    </td>
                    <td className="cell-wide">
                      {row.description}
                      {row.resolution_note && (
                        <span className="small muted">{row.resolution_note}</span>
                      )}
                    </td>
                    <td>
                      <Badge tone={DISPUTE_TONE[row.status] ?? "neutral"}>
                        {row.status_display}
                      </Badge>
                      {row.resolved_at && (
                        <span className="small muted">
                          {formatDateTime(row.resolved_at, locale)}
                        </span>
                      )}
                    </td>
                    <td>
                      <span className="small">{formatDateTime(row.created_at, locale)}</span>
                    </td>
                    <td>
                      {row.status === "OPEN" || row.status === "UNDER_REVIEW" ? (
                        <Button size="sm" onClick={() => openResolve(row)}>
                          {copy.actions}
                        </Button>
                      ) : (
                        <span className="small muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.data && (
            <Pagination page={page} count={state.data.count} pageSize={50} onChange={setPage} />
          )}
        </>
      )}

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title={copy.titleModal}
        wide
        footer={
          <>
            <Button variant="ghost" onClick={() => setTarget(null)}>
              {t("action.cancel")}
            </Button>
            <Button
              variant={decision === "REJECT" ? "danger" : "primary"}
              loading={busy}
              onClick={() => void submit()}
            >
              {copy.submit}
            </Button>
          </>
        }
      >
        {target && (
          <div className="stack-form">
            <DataRow label={copy.order}>
              <Link to={`/account/orders/${target.order_id}`} className="text-link mono">
                {target.order_id}
              </Link>
            </DataRow>
            <DataRow label={copy.reason}>{target.reason}</DataRow>
            <DataRow label={copy.description}>
              <span className="pre-wrap">{target.description}</span>
            </DataRow>
            <div className="dispute-decisions">
              {(
                [
                  ["BUYER", copy.buyer],
                  ["SELLER", copy.seller],
                  ["REJECT", copy.reject],
                  ["CLOSE", copy.close],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`review-choice ${decision === value ? "active" : ""} ${
                    value === "BUYER" ? "approve" : value === "SELLER" ? "neutral" : "reject"
                  }`}
                  onClick={() => {
                    setDecision(value);
                    if (value !== "BUYER") setRefund(false);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            {decision === "BUYER" && (
              <label className="toggle-row">
                <input
                  type="checkbox"
                  checked={refund}
                  onChange={(event) => setRefund(event.target.checked)}
                />
                <span>
                  <strong>{copy.issueRefund}</strong>
                  <small>{copy.issueRefundHint}</small>
                </span>
              </label>
            )}
            <TextAreaField
              label={copy.note}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={4}
              maxLength={8000}
              placeholder={copy.notePlaceholder}
              required
            />
            {actionError && <InlineNote tone="danger">{actionError}</InlineNote>}
            <InlineNote tone="info">
              {lang === "fa"
                ? "تصمیم نهایی وضعیت سفارش و تسویه را در سرور تغییر می‌دهد و قابل بازگشت نیست."
                : "The final decision changes order and settlement state on the server and cannot be undone."}
            </InlineNote>
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}

export function AdminReportsPage() {
  const { t, lang, locale } = useI18n();
  const toast = useToast();
  const [status, setStatus] = useState("OPEN");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<AdminListingReport | null>(null);
  const [action, setAction] = useState<"DISMISS" | "REMOVE">("DISMISS");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useDocumentTitle(lang === "fa" ? "گزارش آگهی" : "Listing reports");

  const state = useAsync(
    () =>
      adminApi.listingReports({
        page,
        page_size: 50,
        status: status || undefined,
      }),
    [page, status],
  );

  const copy = {
    fa: {
      eyebrow: "نظارت عمومی",
      title: "گزارش آگهی‌ها",
      lede: "گزارش‌های کاربران را بررسی کنید. حذف آگهی نیاز به یادداشت دارد و در audit ثبت می‌شود.",
      status: "وضعیت",
      all: "همه",
      open: "باز",
      reviewed: "بررسی‌شده",
      dismissed: "ردشده",
      listing: "آگهی",
      reporter: "گزارش‌دهنده",
      reason: "دلیل",
      description: "شرح",
      created: "ثبت",
      actions: "بررسی",
      empty: "گزارشی در این وضعیت نیست",
      emptyBody: "گزارش‌ها از صفحهٔ آگهی توسط کاربران ثبت می‌شوند.",
      titleModal: "بررسی گزارش آگهی",
      dismiss: "رد گزارش",
      remove: "حذف آگهی",
      note: "یادداشت",
      notePlaceholder: "نتیجهٔ بررسی و اقدام را بنویسید…",
      submit: "ثبت بررسی",
      done: "بررسی گزارش ثبت شد.",
      noteRequired: "برای حذف آگهی، دلیل را بنویسید.",
      listingStatus: "وضعیت آگهی",
      seller: "فروشنده",
      reportReason: "دلیل گزارش",
      reportBody: "شرح گزارش",
      consequence: "حذف، آگهی را از دسترس عمومی خارج می‌کند و قابل بازگردانی توسط مدیریت است.",
    },
    en: {
      eyebrow: "Public moderation",
      title: "Listing reports",
      lede: "Review user reports. Removing a listing requires a note and is audit-logged.",
      status: "Status",
      all: "All",
      open: "Open",
      reviewed: "Reviewed",
      dismissed: "Dismissed",
      listing: "Listing",
      reporter: "Reporter",
      reason: "Reason",
      description: "Description",
      created: "Created",
      actions: "Review",
      empty: "No report in this state",
      emptyBody: "Users submit reports from the listing page.",
      titleModal: "Review listing report",
      dismiss: "Dismiss report",
      remove: "Remove listing",
      note: "Note",
      notePlaceholder: "Describe the review outcome and action…",
      submit: "Record review",
      done: "Report review recorded.",
      noteRequired: "A reason is required when removing a listing.",
      listingStatus: "Listing status",
      seller: "Seller",
      reportReason: "Report reason",
      reportBody: "Report description",
      consequence: "Removal hides the listing publicly and can be restored by an admin.",
    },
  }[lang];

  const openReview = (row: AdminListingReport) => {
    setTarget(row);
    setAction("DISMISS");
    setNote("");
    setActionError(null);
  };

  const submit = async () => {
    if (!target) return;
    if (action === "REMOVE" && !note.trim()) {
      setActionError(copy.noteRequired);
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await adminApi.reviewListingReport(target.id, action, note.trim());
      toast.push(copy.done, "success");
      setTarget(null);
      state.reload();
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : t("state.errorBody"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminShell active="/admin/reports">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />
      <div className="admin-toolbar">
        <label className="toolbar-select">
          <span>{copy.status}</span>
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">{copy.all}</option>
            <option value="OPEN">{copy.open}</option>
            <option value="REVIEWED">{copy.reviewed}</option>
            <option value="DISMISSED">{copy.dismissed}</option>
          </select>
        </label>
      </div>

      {state.loading ? (
        <LoadingState rows={5} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : (state.data?.results.length ?? 0) === 0 ? (
        <EmptyState title={copy.empty} body={copy.emptyBody} icon={<Flag size={24} />} />
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>{copy.listing}</th>
                  <th>{copy.reporter}</th>
                  <th>{copy.reason}</th>
                  <th>{copy.description}</th>
                  <th>{copy.status}</th>
                  <th>{copy.created}</th>
                  <th>{copy.actions}</th>
                </tr>
              </thead>
              <tbody>
                {state.data?.results.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.listing.book_title}</strong>
                      <span className="small muted">{row.listing.author}</span>
                      <ListingStatusBadge
                        status={row.listing.status}
                        label={formatListingStatus(row.listing.status, t)}
                      />
                    </td>
                    <td>
                      <strong>{row.reporter.display_name}</strong>
                    </td>
                    <td>
                      <Badge tone="danger">{row.reason}</Badge>
                    </td>
                    <td className="cell-wide">{row.description || "—"}</td>
                    <td>
                      <Badge tone={REPORT_TONE[row.status] ?? "neutral"}>{row.status}</Badge>
                      {row.admin_note && <span className="small muted">{row.admin_note}</span>}
                    </td>
                    <td>
                      <span className="small">{formatDateTime(row.created_at, locale)}</span>
                    </td>
                    <td>
                      {row.status === "OPEN" ? (
                        <Button size="sm" onClick={() => openReview(row)}>
                          {copy.actions}
                        </Button>
                      ) : (
                        <span className="small muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.data && (
            <Pagination page={page} count={state.data.count} pageSize={50} onChange={setPage} />
          )}
        </>
      )}

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title={copy.titleModal}
        footer={
          <>
            <Button variant="ghost" onClick={() => setTarget(null)}>
              {t("action.cancel")}
            </Button>
            <Button
              variant={action === "REMOVE" ? "danger" : "primary"}
              loading={busy}
              onClick={() => void submit()}
            >
              {copy.submit}
            </Button>
          </>
        }
      >
        {target && (
          <div className="stack-form">
            <DataRow label={copy.listing}>{target.listing.book_title}</DataRow>
            <DataRow label={copy.seller}>{target.listing.seller.display_name}</DataRow>
            <DataRow label={copy.reportReason}>
              <Badge tone="danger">{target.reason}</Badge>
            </DataRow>
            <DataRow label={copy.reportBody}>{target.description || "—"}</DataRow>
            <div className="review-toggle">
              <button
                type="button"
                className={`review-choice ${action === "DISMISS" ? "active approve" : ""}`}
                onClick={() => setAction("DISMISS")}
              >
                <CheckCircle2 size={16} /> {copy.dismiss}
              </button>
              <button
                type="button"
                className={`review-choice ${action === "REMOVE" ? "active reject" : ""}`}
                onClick={() => setAction("REMOVE")}
              >
                <XCircle size={16} /> {copy.remove}
              </button>
            </div>
            <TextAreaField
              label={copy.note}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={2000}
              placeholder={copy.notePlaceholder}
              required={action === "REMOVE"}
            />
            {actionError && <InlineNote tone="danger">{actionError}</InlineNote>}
            {action === "REMOVE" && <InlineNote tone="warn">{copy.consequence}</InlineNote>}
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}

export function AdminListingsPage() {
  const { t, lang, locale } = useI18n();
  const toast = useToast();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<{ row: AdminListing; action: "REMOVE" | "RESTORE" } | null>(
    null,
  );
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useDocumentTitle(lang === "fa" ? "آگهی‌ها" : "Listings");

  const state = useAsync(
    () =>
      adminApi.listings({
        page,
        page_size: 50,
        status: status || undefined,
        search: search || undefined,
      }),
    [page, status, search],
  );

  const copy = {
    fa: {
      eyebrow: "نظارت محتوا",
      title: "همهٔ آگهی‌ها",
      lede: "وضعیت آگهی‌ها، گزارش‌های باز و اقدام حذف/بازگردانی. حذف با یادداشت اجباری ثبت می‌شود.",
      status: "وضعیت",
      all: "همه",
      search: "جست‌وجوی عنوان، نویسنده یا فروشنده",
      book: "کتاب",
      seller: "فروشنده",
      price: "قیمت",
      condition: "وضعیت نسخه",
      reports: "گزارش باز",
      created: "ساخت",
      actions: "اقدام",
      remove: "حذف",
      restore: "بازگردانی",
      empty: "آگهی‌ای با این فیلتر نیست",
      emptyBody: "فیلتر یا جست‌وجو را تغییر دهید.",
      removeTitle: "حذف آگهی",
      restoreTitle: "بازگردانی آگهی",
      removeBody: "آگهی از دسترس عمومی خارج می‌شود. دلیل برای فروشنده و audit ثبت می‌شود.",
      restoreBody: "آگهی به چرخهٔ عمومی بازمی‌گردد. دلیل را ثبت کنید.",
      note: "یادداشت مدیریت",
      removeNote: "دلیل حذف الزامی است.",
      submit: "ثبت اقدام",
      doneRemove: "آگهی حذف شد.",
      doneRestore: "آگهی بازگردانده شد.",
      detail: "جزئیات عمومی",
      removedAt: "زمان حذف",
      adminNote: "یادداشت مدیریت",
    },
    en: {
      eyebrow: "Content moderation",
      title: "All listings",
      lede: "Listing states, open reports and remove/restore actions. Removal requires a note.",
      status: "Status",
      all: "All",
      search: "Search title, author or seller",
      book: "Book",
      seller: "Seller",
      price: "Price",
      condition: "Copy condition",
      reports: "Open reports",
      created: "Created",
      actions: "Action",
      remove: "Remove",
      restore: "Restore",
      empty: "No listing matches",
      emptyBody: "Change the filter or search.",
      removeTitle: "Remove listing",
      restoreTitle: "Restore listing",
      removeBody: "The listing is hidden publicly. The reason is recorded for the seller and audit log.",
      restoreBody: "The listing returns to public circulation. Record the reason.",
      note: "Admin note",
      removeNote: "A removal reason is required.",
      submit: "Record action",
      doneRemove: "Listing removed.",
      doneRestore: "Listing restored.",
      detail: "Public details",
      removedAt: "Removed at",
      adminNote: "Admin note",
    },
  }[lang];

  const submit = async () => {
    if (!target) return;
    if (target.action === "REMOVE" && !note.trim()) {
      setActionError(copy.removeNote);
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await adminApi.moderateListing(target.row.id, target.action, note.trim());
      toast.push(target.action === "REMOVE" ? copy.doneRemove : copy.doneRestore, "success");
      setTarget(null);
      setNote("");
      state.reload();
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : t("state.errorBody"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminShell active="/admin/listings">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />
      <div className="admin-toolbar">
        <label className="toolbar-select">
          <span>{copy.status}</span>
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">{copy.all}</option>
            {["DRAFT", "ACTIVE", "RESERVED", "SOLD", "UNAVAILABLE", "REMOVED"].map((value) => (
              <option key={value} value={value}>
                {formatListingStatus(value, t)}
              </option>
            ))}
          </select>
        </label>
        <label className="admin-search">
          <Search size={15} />
          <input
            type="search"
            value={search}
            placeholder={copy.search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>
      </div>

      {state.loading ? (
        <LoadingState rows={5} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : (state.data?.results.length ?? 0) === 0 ? (
        <EmptyState title={copy.empty} body={copy.emptyBody} icon={<Layers size={24} />} />
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>{copy.book}</th>
                  <th>{copy.seller}</th>
                  <th>{copy.price}</th>
                  <th>{copy.condition}</th>
                  <th>{copy.status}</th>
                  <th>{copy.reports}</th>
                  <th>{copy.created}</th>
                  <th>{copy.actions}</th>
                </tr>
              </thead>
              <tbody>
                {state.data?.results.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.book_title}</strong>
                      <span className="small muted">{row.author}</span>
                      <span className="small muted mono">#{row.id}</span>
                    </td>
                    <td>
                      <strong>{row.seller.display_name}</strong>
                      <span className="small muted" dir="ltr">
                        {row.seller_phone}
                      </span>
                    </td>
                    <td>
                      <Money rial={row.price_rial} showToman />
                    </td>
                    <td>
                      <span className="small">{formatCondition(row.condition, t)}</span>
                    </td>
                    <td>
                      <ListingStatusBadge
                        status={row.status}
                        label={formatListingStatus(row.status, t)}
                      />
                      {row.admin_note && <span className="small muted">{row.admin_note}</span>}
                    </td>
                    <td>
                      <Badge tone={row.open_reports_count > 0 ? "danger" : "muted"}>
                        {formatNumber(row.open_reports_count, locale)}
                      </Badge>
                    </td>
                    <td>
                      <span className="small">{formatDateTime(row.created_at, locale)}</span>
                    </td>
                    <td>
                      <div className="inline-actions">
                        {row.status === "REMOVED" ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setTarget({ row, action: "RESTORE" });
                              setNote("");
                              setActionError(null);
                            }}
                          >
                            {copy.restore}
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => {
                              setTarget({ row, action: "REMOVE" });
                              setNote("");
                              setActionError(null);
                            }}
                          >
                            {copy.remove}
                          </Button>
                        )}
                        <Link to={`/listings/${row.id}`} className="text-link small">
                          {copy.detail} <ArrowUpRight size={12} />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.data && (
            <Pagination page={page} count={state.data.count} pageSize={50} onChange={setPage} />
          )}
        </>
      )}

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title={target?.action === "REMOVE" ? copy.removeTitle : copy.restoreTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setTarget(null)}>
              {t("action.cancel")}
            </Button>
            <Button
              variant={target?.action === "REMOVE" ? "danger" : "primary"}
              loading={busy}
              onClick={() => void submit()}
            >
              {copy.submit}
            </Button>
          </>
        }
      >
        {target && (
          <div className="stack-form">
            <DataRow label={copy.book}>{target.row.book_title}</DataRow>
            <DataRow label={copy.seller}>{target.row.seller.display_name}</DataRow>
            <p className="small muted">
              {target.action === "REMOVE" ? copy.removeBody : copy.restoreBody}
            </p>
            <TextAreaField
              label={copy.note}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={2000}
              required={target.action === "REMOVE"}
            />
            {actionError && <InlineNote tone="danger">{actionError}</InlineNote>}
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}

export function AdminPaymentsPage() {
  const { t, lang, locale } = useI18n();
  const toast = useToast();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<AdminPayment | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useDocumentTitle(lang === "fa" ? "پرداخت‌ها" : "Payments");

  const state = useAsync(
    () =>
      adminApi.payments({
        page,
        page_size: 50,
        status: status || undefined,
        search: search || undefined,
      }),
    [page, status, search],
  );

  const copy = {
    fa: {
      eyebrow: "دفتر پرداخت",
      title: "پرداخت‌ها",
      lede: "پرداخت‌ها و رویدادهای ارائه‌دهنده. تأیید دستی فقط از مسیر سرور انجام می‌شود و موفقیت را رابط نمی‌سازد.",
      status: "وضعیت",
      all: "همه",
      search: "جست‌وجوی شناسه، مرجع یا سفارش",
      order: "سفارش",
      provider: "ارائه‌دهنده",
      amount: "مبلغ",
      created: "ثبت",
      reference: "مرجع",
      verify: "تأیید سمت سرور",
      verifyTitle: "تأیید پرداخت",
      verifyBody: "درخواست تأیید به ارائه‌دهندهٔ پرداخت ارسال می‌شود. اگر ارائه‌دهنده غیرفعال یا ناموفق باشد، وضعیت واقعی سرور ثبت می‌شود.",
      verifySubmit: "ارسال تأیید",
      verifyDone: "نتیجهٔ تأیید از سرور دریافت شد.",
      verifyWarning: "هرگز پرداخت را از روی مشاهدهٔ رابط تأییدشده فرض نکنید.",
      empty: "پرداختی در این فیلتر نیست",
      emptyBody: "پرداخت‌ها پس از آغاز پرداخت سفارش ساخته می‌شوند.",
      events: "رویدادها",
      failure: "علت شکست",
      refunded: "بازپرداخت‌شده",
      remaining: "باقی‌مانده قابل بازپرداخت",
      orderStatus: "وضعیت سفارش",
    },
    en: {
      eyebrow: "Payment ledger",
      title: "Payments",
      lede: "Payments and provider events. Manual verification goes through the server and never invents success in the UI.",
      status: "Status",
      all: "All",
      search: "Search ID, reference or order",
      order: "Order",
      provider: "Provider",
      amount: "Amount",
      created: "Created",
      reference: "Reference",
      verify: "Server-side verify",
      verifyTitle: "Verify payment",
      verifyBody: "A verification request is sent to the payment provider. If the provider is disabled or fails, the real server state is recorded.",
      verifySubmit: "Send verification",
      verifyDone: "Verification result received from the server.",
      verifyWarning: "Never assume a payment is verified just because the UI shows it.",
      empty: "No payment in this filter",
      emptyBody: "Payments are created after an order initiates payment.",
      events: "Events",
      failure: "Failure reason",
      refunded: "Refunded",
      remaining: "Remaining refundable",
      orderStatus: "Order status",
    },
  }[lang];

  const verify = async () => {
    if (!target) return;
    setBusy(true);
    setActionError(null);
    try {
      await adminApi.verifyPayment(target.id);
      toast.push(copy.verifyDone, "success");
      setTarget(null);
      state.reload();
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : t("state.errorBody"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminShell active="/admin/payments">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />
      <div className="admin-toolbar">
        <label className="toolbar-select">
          <span>{copy.status}</span>
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">{copy.all}</option>
            {[
              "INITIATED",
              "INITIATION_UNKNOWN",
              "PENDING",
              "VERIFIED",
              "FAILED",
              "LATE_SUCCESS",
              "REFUND_PENDING",
              "PARTIALLY_REFUNDED",
              "REFUNDED",
            ].map((value) => (
              <option key={value} value={value}>
                {formatPaymentStatus(value, t)}
              </option>
            ))}
          </select>
        </label>
        <label className="admin-search">
          <Search size={15} />
          <input
            type="search"
            value={search}
            placeholder={copy.search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>
      </div>

      {state.loading ? (
        <LoadingState rows={5} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : (state.data?.results.length ?? 0) === 0 ? (
        <EmptyState title={copy.empty} body={copy.emptyBody} icon={<CreditCard size={24} />} />
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>{copy.order}</th>
                  <th>{copy.provider}</th>
                  <th>{copy.amount}</th>
                  <th>{copy.status}</th>
                  <th>{copy.orderStatus}</th>
                  <th>{copy.created}</th>
                  <th>{copy.verify}</th>
                </tr>
              </thead>
              <tbody>
                {state.data?.results.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Link to={`/account/orders/${row.order_id}`} className="text-link mono small">
                        {row.order_id.slice(0, 8)}…
                      </Link>
                      <span className="small muted mono">{row.id.slice(0, 8)}…</span>
                    </td>
                    <td>
                      <strong>{row.provider || "—"}</strong>
                      <span className="small muted" dir="ltr">
                        {row.provider_reference || "—"}
                      </span>
                      <span className="small muted">
                        {copy.events}: {formatNumber(row.events.length, locale)}
                      </span>
                    </td>
                    <td>
                      <Money rial={row.amount_rial} showToman />
                      <span className="small muted">
                        {copy.refunded}: {formatMoney(row.refunded_amount_rial, locale, t("common.rial"))}
                      </span>
                      <span className="small muted">
                        {copy.remaining}:{" "}
                        {formatMoney(row.remaining_refundable_rial, locale, t("common.rial"))}
                      </span>
                    </td>
                    <td>
                      <Badge
                        tone={
                          row.status === "VERIFIED"
                            ? "success"
                            : row.status === "FAILED"
                              ? "danger"
                              : row.status === "REFUNDED"
                                ? "muted"
                                : "warning"
                        }
                      >
                        {formatPaymentStatus(row.status, t)}
                      </Badge>
                      {row.failure_reason && (
                        <span className="small danger-text">
                          {copy.failure}: {row.failure_reason}
                        </span>
                      )}
                    </td>
                    <td>
                      <OrderStatusBadge
                        status={row.order_status}
                        label={formatOrderStatus(row.order_status, t)}
                      />
                    </td>
                    <td>
                      <span className="small">{formatDateTime(row.created_at, locale)}</span>
                    </td>
                    <td>
                      {!["VERIFIED", "REFUNDED", "LATE_SUCCESS"].includes(row.status) ? (
                        <Button size="sm" variant="secondary" onClick={() => setTarget(row)}>
                          {copy.verify}
                        </Button>
                      ) : (
                        <span className="small muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.data && (
            <Pagination page={page} count={state.data.count} pageSize={50} onChange={setPage} />
          )}
        </>
      )}

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title={copy.verifyTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setTarget(null)}>
              {t("action.cancel")}
            </Button>
            <Button loading={busy} onClick={() => void verify()}>
              {copy.verifySubmit}
            </Button>
          </>
        }
      >
        {target && (
          <div className="stack-form">
            <DataRow label={copy.provider}>{target.provider}</DataRow>
            <DataRow label={copy.amount}>
              <Money rial={target.amount_rial} showToman />
            </DataRow>
            <DataRow label={copy.reference}>
              <span dir="ltr">{target.provider_reference || "—"}</span>
            </DataRow>
            <p className="small muted">{copy.verifyBody}</p>
            <InlineNote tone="warn">{copy.verifyWarning}</InlineNote>
            {actionError && <InlineNote tone="danger">{actionError}</InlineNote>}
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}

export function AdminOrdersPage() {
  const { t, lang, locale } = useI18n();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  useDocumentTitle(lang === "fa" ? "سفارش‌های مدیریت" : "Admin orders");

  const state = useAsync(
    () =>
      ordersApi.list({
        page,
        page_size: 50,
        status: status || undefined,
        ordering: "-created_at",
      }),
    [page, status],
  );

  const copy = {
    fa: {
      eyebrow: "دفتر سفارش",
      title: "همهٔ سفارش‌ها",
      lede: "نمای مدیریت روی سفارش‌های C2C و تأمین‌شده. جزئیات و اقدام‌های واقعی در صفحهٔ سفارش است.",
      status: "وضعیت",
      all: "همه",
      order: "سفارش",
      book: "کتاب",
      buyer: "خریدار",
      seller: "فروشنده",
      total: "مبلغ",
      payment: "پرداخت",
      created: "ثبت",
      open: "جزئیات",
      empty: "سفارشی با این فیلتر نیست",
      emptyBody: "وضعیت را تغییر دهید یا بعداً بررسی کنید.",
      staffNote: "شما با نقش مدیریت همهٔ سفارش‌ها را می‌بینید. اقدام‌های مالی حساس از بخش‌های مربوطه انجام می‌شود.",
    },
    en: {
      eyebrow: "Order ledger",
      title: "All orders",
      lede: "Admin view over C2C and supplied orders. Details and real actions live on the order page.",
      status: "Status",
      all: "All",
      order: "Order",
      book: "Book",
      buyer: "Buyer",
      seller: "Seller",
      total: "Amount",
      payment: "Payment",
      created: "Created",
      open: "Details",
      empty: "No order in this filter",
      emptyBody: "Change the status filter or check later.",
      staffNote: "As staff you see every order. Sensitive financial actions are performed in their dedicated sections.",
    },
  }[lang];

  return (
    <AdminShell active="/admin/orders">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />
      <InlineNote tone="info">{copy.staffNote}</InlineNote>
      <div className="admin-toolbar">
        <label className="toolbar-select">
          <span>{copy.status}</span>
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">{copy.all}</option>
            {[
              "AWAITING_PAYMENT",
              "PAID",
              "READY_FOR_HANDOVER",
              "COMPLETED",
              "CANCELLATION_REVIEW",
              "CANCELLED",
              "DISPUTED",
              "REFUND_PENDING",
              "REFUNDED",
              "EXPIRED",
            ].map((value) => (
              <option key={value} value={value}>
                {formatOrderStatus(value, t)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {state.loading ? (
        <LoadingState rows={5} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : (state.data?.results.length ?? 0) === 0 ? (
        <EmptyState title={copy.empty} body={copy.emptyBody} icon={<Package size={24} />} />
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>{copy.order}</th>
                  <th>{copy.book}</th>
                  <th>{copy.buyer}</th>
                  <th>{copy.seller}</th>
                  <th>{copy.total}</th>
                  <th>{copy.payment}</th>
                  <th>{copy.created}</th>
                  <th>{copy.open}</th>
                </tr>
              </thead>
              <tbody>
                {state.data?.results.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <span className="mono small">{row.id.slice(0, 8)}…</span>
                      <Badge tone={row.kind === "C2C" ? "neutral" : "accent"}>{row.kind}</Badge>
                      <OrderStatusBadge
                        status={row.status}
                        label={formatOrderStatus(row.status, t)}
                      />
                    </td>
                    <td>
                      <strong>{row.item.title_snapshot}</strong>
                      <span className="small muted">
                        {formatMoney(row.item.unit_price_rial, locale, t("common.rial"))}
                      </span>
                    </td>
                    <td>{row.buyer.display_name}</td>
                    <td>{row.seller?.display_name ?? "CampusBook"}</td>
                    <td>
                      <Money rial={row.total_amount_rial} showToman />
                    </td>
                    <td>
                      <Badge tone={row.payment_status === "VERIFIED" ? "success" : "muted"}>
                        {formatPaymentStatus(row.payment_status, t)}
                      </Badge>
                    </td>
                    <td>
                      <span className="small">{formatDateTime(row.created_at, locale)}</span>
                    </td>
                    <td>
                      <Link
                        to={`/account/orders/${row.id}`}
                        className="btn btn-ghost btn-sm"
                      >
                        {copy.open} <ArrowUpRight size={13} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.data && (
            <Pagination page={page} count={state.data.count} pageSize={50} onChange={setPage} />
          )}
        </>
      )}
    </AdminShell>
  );
}

export function AdminUsersPage() {
  const { t, lang, locale } = useI18n();
  const { user: me } = useAuth();
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [verification, setVerification] = useState("");
  const [active, setActive] = useState("");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<AdminUser | null>(null);
  const [action, setAction] = useState<"SUSPEND" | "REACTIVATE">("SUSPEND");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useDocumentTitle(lang === "fa" ? "کاربران" : "Users");

  const state = useAsync(
    () =>
      adminApi.users({
        page,
        page_size: 50,
        search: search || undefined,
        student_profile__verification_status: verification || undefined,
        is_active: active || undefined,
      }),
    [page, search, verification, active],
  );

  const copy = {
    fa: {
      eyebrow: "هویت و دسترسی",
      title: "کاربران",
      lede: "کاربران، وضعیت تأیید، نقش و تاریخ عضویت. تعلیق و فعال‌سازی فقط با دلیل ثبت می‌شود.",
      search: "جست‌وجوی نام، موبایل یا شماره دانشجویی",
      verification: "تأیید",
      all: "همه",
      active: "فعال",
      suspended: "تعلیق‌شده",
      status: "وضعیت",
      user: "کاربر",
      university: "دانشگاه",
      joined: "عضویت",
      listings: "آگهی",
      orders: "سفارش",
      role: "نقش",
      actions: "اقدام",
      suspend: "تعلیق",
      reactivate: "فعال‌سازی",
      empty: "کاربری با این فیلتر نیست",
      emptyBody: "جست‌وجو یا فیلتر را تغییر دهید.",
      suspendTitle: "تعلیق حساب",
      reactivateTitle: "فعال‌سازی حساب",
      suspendBody: "حساب غیرفعال می‌شود و ورود/اقدام‌های آن محدود می‌شود. دلیل برای audit ثبت می‌شود.",
      reactivateBody: "حساب دوباره فعال می‌شود. دلیل را ثبت کنید.",
      reason: "دلیل",
      submit: "ثبت",
      done: "وضعیت حساب تغییر کرد.",
      reasonRequired: "دلیل را وارد کنید.",
      selfNote: "حساب خودتان را نمی‌توانید تعلیق کنید.",
      admin: "مدیر",
      student: "دانشجو",
      noStudent: "بدون پروفایل دانشجویی",
      verifiedStudents: "دانشجویان تأییدشده",
    },
    en: {
      eyebrow: "Identity & access",
      title: "Users",
      lede: "Users, verification, role and join date. Suspension and reactivation require a recorded reason.",
      search: "Search name, phone or student number",
      verification: "Verification",
      all: "All",
      active: "Active",
      suspended: "Suspended",
      status: "Status",
      user: "User",
      university: "University",
      joined: "Joined",
      listings: "Listings",
      orders: "Orders",
      role: "Role",
      actions: "Action",
      suspend: "Suspend",
      reactivate: "Reactivate",
      empty: "No user matches",
      emptyBody: "Change the search or filter.",
      suspendTitle: "Suspend account",
      reactivateTitle: "Reactivate account",
      suspendBody: "The account becomes inactive and sign-in/actions are restricted. The reason is audit-logged.",
      reactivateBody: "The account becomes active again. Record the reason.",
      reason: "Reason",
      submit: "Record",
      done: "Account status changed.",
      reasonRequired: "Enter a reason.",
      selfNote: "You cannot suspend your own account.",
      admin: "Admin",
      student: "Student",
      noStudent: "No student profile",
      verifiedStudents: "Verified students",
    },
  }[lang];

  const openAction = (row: AdminUser) => {
    setTarget(row);
    setAction(row.is_active ? "SUSPEND" : "REACTIVATE");
    setReason("");
    setActionError(null);
  };

  const submit = async () => {
    if (!target) return;
    if (!reason.trim()) {
      setActionError(copy.reasonRequired);
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await adminApi.setUserStatus(target.id, action, reason.trim());
      toast.push(copy.done, "success");
      setTarget(null);
      state.reload();
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : t("state.errorBody"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminShell active="/admin/users">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />
      <div className="admin-toolbar">
        <label className="admin-search">
          <Search size={15} />
          <input
            type="search"
            value={search}
            placeholder={copy.search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <label className="toolbar-select">
          <span>{copy.verification}</span>
          <select
            value={verification}
            onChange={(event) => {
              setVerification(event.target.value);
              setPage(1);
            }}
          >
            <option value="">{copy.all}</option>
            {["UNVERIFIED", "PENDING", "VERIFIED", "REJECTED", "SUSPENDED"].map((value) => (
              <option key={value} value={value}>
                {formatVerification(value, t)}
              </option>
            ))}
          </select>
        </label>
        <label className="toolbar-select">
          <span>{copy.status}</span>
          <select
            value={active}
            onChange={(event) => {
              setActive(event.target.value);
              setPage(1);
            }}
          >
            <option value="">{copy.all}</option>
            <option value="true">{copy.active}</option>
            <option value="false">{copy.suspended}</option>
          </select>
        </label>
      </div>

      {state.loading ? (
        <LoadingState rows={5} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : (state.data?.results.length ?? 0) === 0 ? (
        <EmptyState title={copy.empty} body={copy.emptyBody} icon={<Users size={24} />} />
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>{copy.user}</th>
                  <th>{copy.university}</th>
                  <th>{copy.role}</th>
                  <th>{copy.status}</th>
                  <th>{copy.listings}</th>
                  <th>{copy.orders}</th>
                  <th>{copy.joined}</th>
                  <th>{copy.actions}</th>
                </tr>
              </thead>
              <tbody>
                {state.data?.results.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.full_name}</strong>
                      <span className="small muted" dir="ltr">
                        {row.phone}
                      </span>
                      {row.email && (
                        <span className="small muted" dir="ltr">
                          {row.email}
                        </span>
                      )}
                    </td>
                    <td>
                      {row.university ?? "—"}
                      {row.student_number && (
                        <span className="small muted" dir="ltr">
                          {row.student_number}
                        </span>
                      )}
                    </td>
                    <td>
                      <Badge tone={row.is_staff ? "accent" : "muted"}>
                        {row.is_staff ? copy.admin : copy.student}
                      </Badge>
                      {row.is_superuser && <Badge tone="danger">superuser</Badge>}
                    </td>
                    <td>
                      <Badge tone={row.is_active ? "success" : "danger"}>
                        {row.is_active ? copy.active : copy.suspended}
                      </Badge>
                      <Badge tone={row.profile_status === "VERIFIED" ? "success" : "warning"}>
                        {row.profile_status
                          ? formatVerification(row.profile_status, t)
                          : copy.noStudent}
                      </Badge>
                      {row.is_phone_verified && (
                        <span className="small success-text">
                          <BadgeCheck size={12} /> {t("auth.phoneVerified")}
                        </span>
                      )}
                    </td>
                    <td>{formatNumber(row.listings_count, locale)}</td>
                    <td>{formatNumber(row.orders_count, locale)}</td>
                    <td>
                      <span className="small">{formatDateTime(row.date_joined, locale)}</span>
                    </td>
                    <td>
                      {row.id === me?.id ? (
                        <span className="small muted">{copy.selfNote}</span>
                      ) : (
                        <Button
                          size="sm"
                          variant={row.is_active ? "danger" : "secondary"}
                          onClick={() => openAction(row)}
                        >
                          {row.is_active ? copy.suspend : copy.reactivate}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.data && (
            <Pagination page={page} count={state.data.count} pageSize={50} onChange={setPage} />
          )}
        </>
      )}

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title={action === "SUSPEND" ? copy.suspendTitle : copy.reactivateTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setTarget(null)}>
              {t("action.cancel")}
            </Button>
            <Button
              variant={action === "SUSPEND" ? "danger" : "primary"}
              loading={busy}
              onClick={() => void submit()}
            >
              {copy.submit}
            </Button>
          </>
        }
      >
        {target && (
          <div className="stack-form">
            <DataRow label={copy.user}>
              {target.full_name} · <span dir="ltr">{target.phone}</span>
            </DataRow>
            <p className="small muted">
              {action === "SUSPEND" ? copy.suspendBody : copy.reactivateBody}
            </p>
            <TextAreaField
              label={copy.reason}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              maxLength={4000}
              required
            />
            {actionError && <InlineNote tone="danger">{actionError}</InlineNote>}
            <InlineNote tone="warn">
              {lang === "fa"
                ? "این اقدام در گزارش ممیزی و اعلان‌های امنیتی ثبت می‌شود."
                : "This action is recorded in the audit log and security notifications."}
            </InlineNote>
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}

// Kept for the catalog/system pages and shared action type exports.
export type { ReviewTarget };

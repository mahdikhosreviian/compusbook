import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { adminApi } from "../api/endpoints";
import type {
  AdminListingReport,
  AdminPayment,
  AdminSettings,
  AdminVerification,
  BookRequest,
  ListingStatus,
  PaymentStatus,
  StudentVerificationStatus,
} from "../api/types";
import { useApiResource } from "../hooks/useApiResource";
import { usePageMeta } from "../hooks/useUtilities";
import { useI18n } from "../i18n/I18nContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { AdminCatalogPanel } from "../components/admin/AdminCatalogPanel";
import { Badge, PriceDisplay, type BadgeTone } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { SelectField, TextArea, TextField } from "../components/ui/Field";
import { Modal } from "../components/ui/Modal";
import {
  EmptyState,
  ErrorState,
  InlineNotice,
  PageLoader,
} from "../components/ui/States";
import { errorText } from "../lib/errors";
import {
  orderStatusKey,
  paymentStatusKey,
  paymentStatusTone,
} from "../lib/orderStatus";
import {
  IconBell,
  IconBook,
  IconGrid,
  IconHome,
  IconMessage,
  IconPackage,
  IconSettings,
  IconShield,
  IconStar,
  IconWallet,
} from "../components/Icons";

type Tab =
  | "dashboard"
  | "catalog"
  | "verifications"
  | "cancellations"
  | "payments"
  | "requests"
  | "settings"
  | "audit"
  | "chat"
  | "privateChat"
  | "support"
  | "users"
  | "listings"
  | "reports";

type DecisionState = {
  kind: "verification" | "cancellation";
  id: number;
  label: string;
  decision: "APPROVE" | "REJECT";
};

type ModerationState = {
  kind: "user" | "listing" | "report";
  id: number;
  label: string;
  action: "SUSPEND" | "REACTIVATE" | "REMOVE" | "RESTORE" | "DISMISS";
};

const TABS: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
  { id: "dashboard", label: "admin.dashboard", icon: <IconHome size={16} /> },
  { id: "catalog", label: "admin.catalog", icon: <IconBook size={16} /> },
  { id: "verifications", label: "admin.verifications", icon: <IconShield size={16} /> },
  { id: "cancellations", label: "admin.cancellations", icon: <IconPackage size={16} /> },
  { id: "payments", label: "admin.payments", icon: <IconWallet size={16} /> },
  { id: "requests", label: "admin.requests", icon: <IconBook size={16} /> },
  { id: "settings", label: "admin.settings", icon: <IconSettings size={16} /> },
  { id: "audit", label: "admin.audit", icon: <IconBell size={16} /> },
  { id: "chat", label: "admin.chat", icon: <IconMessage size={16} /> },
  { id: "privateChat", label: "admin.privateChat", icon: <IconMessage size={16} /> },
  { id: "support", label: "admin.support", icon: <IconMessage size={16} /> },
  { id: "users", label: "admin.users", icon: <IconGrid size={16} /> },
  { id: "listings", label: "admin.listings", icon: <IconStar size={16} /> },
  { id: "reports", label: "admin.reports", icon: <IconStar size={16} /> },
];

const UNAVAILABLE: Partial<Record<Tab, { title: string; text: string }>> = {
  chat: { title: "admin.chat", text: "admin.chatMissing" },
  privateChat: { title: "admin.privateChat", text: "admin.privateChatMissing" },
  support: { title: "admin.support", text: "admin.supportMissing" },
};

function decisionTone(
  status: "PENDING" | "APPROVED" | "REJECTED",
): BadgeTone {
  if (status === "APPROVED") return "emerald";
  if (status === "REJECTED") return "danger";
  return "warning";
}

function decisionKey(status: "PENDING" | "APPROVED" | "REJECTED"): string {
  if (status === "APPROVED") return "admin.approved";
  if (status === "REJECTED") return "admin.rejected";
  return "admin.pending";
}

function profileStatusKey(status: StudentVerificationStatus | null): string {
  switch (status) {
    case "PENDING":
      return "verification.pending";
    case "VERIFIED":
      return "verification.verified";
    case "REJECTED":
      return "verification.rejected";
    case "SUSPENDED":
      return "verification.suspended";
    case "UNVERIFIED":
    case null:
      return "verification.unverified";
  }
}

function profileStatusTone(status: StudentVerificationStatus | null): BadgeTone {
  switch (status) {
    case "VERIFIED":
      return "emerald";
    case "PENDING":
      return "warning";
    case "REJECTED":
    case "SUSPENDED":
      return "danger";
    case "UNVERIFIED":
    case null:
      return "muted";
  }
}

function listingStatusKey(status: ListingStatus): string {
  switch (status) {
    case "DRAFT":
      return "listing.statusDraft";
    case "ACTIVE":
      return "listing.statusActive";
    case "RESERVED":
      return "listing.statusReserved";
    case "SOLD":
      return "listing.statusSold";
    case "UNAVAILABLE":
      return "listing.statusUnavailable";
    case "REMOVED":
      return "listing.statusRemoved";
  }
}

function listingStatusTone(status: ListingStatus): BadgeTone {
  switch (status) {
    case "ACTIVE":
      return "emerald";
    case "DRAFT":
      return "ice";
    case "RESERVED":
      return "warning";
    case "SOLD":
      return "success";
    case "UNAVAILABLE":
      return "muted";
    case "REMOVED":
      return "danger";
  }
}

function reportStatusKey(status: AdminListingReport["status"]): string {
  if (status === "REVIEWED") return "admin.reportReviewed";
  if (status === "DISMISSED") return "admin.reportDismissed";
  return "admin.reportOpen";
}

function reportStatusTone(status: AdminListingReport["status"]): BadgeTone {
  if (status === "REVIEWED") return "danger";
  if (status === "DISMISSED") return "muted";
  return "warning";
}

function reportReasonKey(reason: AdminListingReport["reason"]): string {
  switch (reason) {
    case "WRONG_INFO":
      return "admin.reasonWrongInfo";
    case "FRAUD":
      return "admin.reasonFraud";
    case "PROHIBITED":
      return "admin.reasonProhibited";
    case "OTHER":
      return "admin.reasonOther";
  }
}

function moderationActionKey(action: ModerationState["action"]): string {
  switch (action) {
    case "SUSPEND":
      return "admin.suspend";
    case "REACTIVATE":
      return "admin.reactivate";
    case "REMOVE":
      return "admin.removeListing";
    case "RESTORE":
      return "admin.restoreListing";
    case "DISMISS":
      return "admin.dismissReport";
  }
}

function requestStatusKey(status: BookRequest["status"]): string {
  switch (status) {
    case "OPEN":
      return "requests.statusOpen";
    case "QUOTED":
      return "requests.statusQuoted";
    case "ACCEPTED":
      return "requests.statusAccepted";
    case "FULFILLED":
      return "requests.statusFulfilled";
    case "CANCELLED":
      return "requests.statusCancelled";
    case "EXPIRED":
      return "requests.statusExpired";
  }
}

function requestStatusTone(status: BookRequest["status"]): BadgeTone {
  switch (status) {
    case "OPEN":
      return "ice";
    case "QUOTED":
      return "warning";
    case "ACCEPTED":
      return "success";
    case "FULFILLED":
      return "emerald";
    case "CANCELLED":
    case "EXPIRED":
      return "muted";
  }
}

function metadataPreview(value: Record<string, unknown>): string {
  try {
    const text = JSON.stringify(value);
    return text.length > 90 ? `${text.slice(0, 88)}…` : text;
  } catch {
    return "—";
  }
}

export default function AdminPage() {
  const { t, formatDateTime, formatNumber, formatToman } = useI18n();
  const { showToast } = useToast();
  const { user: currentUser } = useAuth();
  const [tab, setTab] = useState<Tab>("dashboard");
  const [decision, setDecision] = useState<DecisionState | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [moderation, setModeration] = useState<ModerationState | null>(null);
  const [moderationNote, setModerationNote] = useState("");
  const [moderationBusy, setModerationBusy] = useState(false);
  const [moderationError, setModerationError] = useState<string | null>(null);
  const [verifyTarget, setVerifyTarget] = useState<AdminPayment | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [docPreview, setDocPreview] = useState<{
    url: string;
    name: string;
    type: string;
  } | null>(null);
  const [docBusy, setDocBusy] = useState<number | null>(null);

  usePageMeta(t("admin.title"), t("admin.subtitle"));
  const analytics = useApiResource(
    () => adminApi.analytics(),
    [],
    tab === "dashboard",
  );
  const verifications = useApiResource(
    () => adminApi.verifications({ ordering: "-submitted_at", page_size: 50 }),
    [],
    tab === "verifications",
  );
  const cancellations = useApiResource(
    () => adminApi.cancellations({}),
    [],
    tab === "cancellations",
  );
  const payments = useApiResource(
    () => adminApi.payments({ ordering: "-created_at", page_size: 50 }),
    [],
    tab === "payments",
  );
  const requests = useApiResource(
    () => adminApi.bookRequests({ ordering: "-created_at", page_size: 50 }),
    [],
    tab === "requests",
  );
  const settings = useApiResource(
    () => adminApi.settings(),
    [],
    tab === "settings",
  );
  const audit = useApiResource(
    () => adminApi.auditLogs({ ordering: "-created_at", page_size: 50 }),
    [],
    tab === "audit",
  );
  const users = useApiResource(
    () => adminApi.users({ ordering: "-date_joined", page_size: 50 }),
    [],
    tab === "users",
  );
  const listings = useApiResource(
    () => adminApi.listings({ ordering: "-created_at", page_size: 50 }),
    [],
    tab === "listings",
  );
  const reports = useApiResource(
    () =>
      adminApi.listingReports({ ordering: "-created_at", page_size: 50 }),
    [],
    tab === "reports",
  );

  const unavailable = UNAVAILABLE[tab] ?? null;
  const activeLabel = useMemo(
    () => TABS.find((entry) => entry.id === tab)?.label ?? "admin.title",
    [tab],
  );

  const openDecision = (
    state: Omit<DecisionState, "decision">,
    nextDecision: "APPROVE" | "REJECT",
  ) => {
    setDecision({ ...state, decision: nextDecision });
    setDecisionNote("");
    setDecisionError(null);
  };

  const submitDecision = async () => {
    if (!decision) return;
    setDecisionBusy(true);
    setDecisionError(null);
    try {
      if (decision.kind === "verification") {
        await adminApi.reviewVerification(
          decision.id,
          decision.decision,
          decisionNote.trim(),
        );
      } else {
        await adminApi.decideCancellation(
          decision.id,
          decision.decision,
          decisionNote.trim(),
        );
      }
      showToast({ message: t("admin.decided"), type: "success" });
      setDecision(null);
      if (decision.kind === "verification") {
        verifications.reload();
      } else {
        cancellations.reload();
        payments.reload();
      }
    } catch (error) {
      setDecisionError(errorText(error, t));
    } finally {
      setDecisionBusy(false);
    }
  };

  const openModeration = (state: ModerationState) => {
    setModeration(state);
    setModerationNote("");
    setModerationError(null);
  };

  const submitModeration = async () => {
    if (!moderation) return;
    setModerationBusy(true);
    setModerationError(null);
    try {
      if (moderation.kind === "user") {
        await adminApi.setUserStatus(
          moderation.id,
          moderation.action as "SUSPEND" | "REACTIVATE",
          moderationNote.trim(),
        );
        users.reload();
      } else if (moderation.kind === "listing") {
        await adminApi.moderateListing(
          moderation.id,
          moderation.action as "REMOVE" | "RESTORE",
          moderationNote.trim(),
        );
        listings.reload();
        reports.reload();
      } else {
        await adminApi.reviewListingReport(
          moderation.id,
          moderation.action as "REMOVE" | "DISMISS",
          moderationNote.trim(),
        );
        reports.reload();
        listings.reload();
      }
      showToast({ message: t("admin.moderated"), type: "success" });
      setModeration(null);
    } catch (error) {
      setModerationError(errorText(error, t));
    } finally {
      setModerationBusy(false);
    }
  };

  const submitVerifyPayment = async () => {
    if (!verifyTarget) return;
    setVerifyBusy(true);
    setVerifyError(null);
    try {
      await adminApi.verifyPayment(verifyTarget.id);
      showToast({ message: t("admin.paymentVerified"), type: "success" });
      setVerifyTarget(null);
      payments.reload();
    } catch (error) {
      setVerifyError(errorText(error, t));
    } finally {
      setVerifyBusy(false);
    }
  };

  const openDocument = async (entry: AdminVerification) => {
    if (!entry.document) return;
    setDocBusy(entry.id);
    try {
      const blob = await adminApi.verificationDocument(entry.id);
      const url = URL.createObjectURL(blob);
      setDocPreview({
        url,
        name: entry.document.original_name,
        type: blob.type || entry.document.content_type,
      });
    } catch (error) {
      showToast({ message: errorText(error, t), type: "error" });
    } finally {
      setDocBusy(null);
    }
  };

  const closeDocument = () => {
    if (docPreview) URL.revokeObjectURL(docPreview.url);
    setDocPreview(null);
  };

  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__copy">
          <span className="eyebrow">{t("common.account")}</span>
          <h1>{t("admin.title")}</h1>
          <p>{t("admin.subtitle")}</p>
        </div>
        <div className="page-head__actions">
          <Badge tone="ice">{t(activeLabel)}</Badge>
        </div>
      </div>

      <div className="admin-layout">
        <nav className="admin-nav" aria-label={t("admin.title")}>
          {TABS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={tab === entry.id ? "is-active" : undefined}
              onClick={() => setTab(entry.id)}
            >
              {entry.icon}
              <span className="grow" style={{ textAlign: "start" }}>
                {t(entry.label)}
              </span>
              {UNAVAILABLE[entry.id] ? (
                <Badge tone="muted">{t("common.unavailableShort")}</Badge>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="admin-panel">
          {unavailable ? (
            <>
              <div className="admin-panel__head">
                <div>
                  <h2>{t(unavailable.title)}</h2>
                  <p>{t("common.backendMissing")}</p>
                </div>
              </div>
              <InlineNotice tone="warning" title={t("common.backendMissing")}>
                {t(unavailable.text)}
              </InlineNotice>
            </>
          ) : null}

          {tab === "catalog" ? <AdminCatalogPanel /> : null}

          {tab === "dashboard" ? (
            <>
              <div className="admin-panel__head">
                <div>
                  <h2>{t("admin.dashboard")}</h2>
                  <p>{t("admin.dashboardHint")}</p>
                </div>
                <div className="row">
                  {analytics.data ? (
                    <span className="small muted">
                      {t("admin.generatedAt")}:{" "}
                      {formatDateTime(analytics.data.generated_at)}
                    </span>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={analytics.loading}
                    onClick={() => analytics.reload()}
                  >
                    {t("admin.refresh")}
                  </Button>
                </div>
              </div>
              {analytics.loading && !analytics.data ? <PageLoader /> : null}
              {analytics.error ? (
                <ErrorState error={analytics.error} onRetry={analytics.reload} />
              ) : null}
              {analytics.data ? (
                <>
                  <div className="admin-metrics">
                    <article className="admin-metric">
                      <span>{t("admin.usersTotal")}</span>
                      <strong>{formatNumber(analytics.data.users.total)}</strong>
                      <small>
                        {formatNumber(analytics.data.users.active)}{" "}
                        {t("admin.activeUsers")} ·{" "}
                        {formatNumber(analytics.data.users.staff)}{" "}
                        {t("admin.roleStaff")}
                      </small>
                    </article>
                    <article className="admin-metric">
                      <span>{t("admin.verifiedStudents")}</span>
                      <strong>
                        {formatNumber(analytics.data.users.verified_students)}
                      </strong>
                      <small>{t("admin.verifiedStudentsHint")}</small>
                    </article>
                    <article className="admin-metric">
                      <span>{t("admin.activeListings")}</span>
                      <strong>
                        {formatNumber(analytics.data.listings.active)}
                      </strong>
                      <small>
                        {formatNumber(analytics.data.listings.reserved)}{" "}
                        {t("listing.statusReserved")} ·{" "}
                        {formatNumber(analytics.data.listings.sold)}{" "}
                        {t("listing.statusSold")}
                      </small>
                    </article>
                    <article className="admin-metric">
                      <span>{t("admin.paidOrders")}</span>
                      <strong>
                        {formatNumber(analytics.data.orders.paid)}
                      </strong>
                      <small>
                        {formatNumber(analytics.data.orders.completed)}{" "}
                        {t("orders.completed")}
                      </small>
                    </article>
                    <article className="admin-metric admin-metric--money">
                      <span>{t("admin.gmv")}</span>
                      <strong>
                        {formatToman(analytics.data.orders.gmv_rial)}
                      </strong>
                      <small>{t("admin.gmvHint")}</small>
                    </article>
                    <article className="admin-metric admin-metric--money">
                      <span>{t("admin.commission")}</span>
                      <strong>
                        {formatToman(analytics.data.orders.commission_rial)}
                      </strong>
                      <small>{t("admin.commissionHint")}</small>
                    </article>
                  </div>

                  <div className="admin-dashboard-grid">
                    <section className="admin-dashboard-block">
                      <h3>{t("admin.queues")}</h3>
                      <dl className="admin-breakdown">
                        <div>
                          <dt>{t("admin.pendingVerifications")}</dt>
                          <dd>
                            <Badge
                              tone={
                                analytics.data.queues.pending_verifications > 0
                                  ? "warning"
                                  : "muted"
                              }
                            >
                              {formatNumber(
                                analytics.data.queues.pending_verifications,
                              )}
                            </Badge>
                          </dd>
                        </div>
                        <div>
                          <dt>{t("admin.pendingCancellations")}</dt>
                          <dd>
                            <Badge
                              tone={
                                analytics.data.queues.pending_cancellations > 0
                                  ? "warning"
                                  : "muted"
                              }
                            >
                              {formatNumber(
                                analytics.data.queues.pending_cancellations,
                              )}
                            </Badge>
                          </dd>
                        </div>
                        <div>
                          <dt>{t("admin.openDisputes")}</dt>
                          <dd>
                            <Badge
                              tone={
                                analytics.data.queues.open_disputes > 0
                                  ? "danger"
                                  : "muted"
                              }
                            >
                              {formatNumber(
                                analytics.data.queues.open_disputes,
                              )}
                            </Badge>
                          </dd>
                        </div>
                        <div>
                          <dt>{t("admin.openListingReports")}</dt>
                          <dd>
                            <Badge
                              tone={
                                analytics.data.queues.open_listing_reports > 0
                                  ? "warning"
                                  : "muted"
                              }
                            >
                              {formatNumber(
                                analytics.data.queues.open_listing_reports,
                              )}
                            </Badge>
                          </dd>
                        </div>
                        <div>
                          <dt>{t("admin.pendingRefunds")}</dt>
                          <dd>
                            <Badge
                              tone={
                                analytics.data.queues.pending_refunds > 0
                                  ? "ice"
                                  : "muted"
                              }
                            >
                              {formatNumber(
                                analytics.data.queues.pending_refunds,
                              )}
                            </Badge>
                          </dd>
                        </div>
                      </dl>
                    </section>

                    <section className="admin-dashboard-block">
                      <h3>{t("admin.ordersBreakdown")}</h3>
                      <dl className="admin-breakdown">
                        <div>
                          <dt>{t("admin.totalOrders")}</dt>
                          <dd>{formatNumber(analytics.data.orders.total)}</dd>
                        </div>
                        <div>
                          <dt>{t("admin.paidOrders")}</dt>
                          <dd>{formatNumber(analytics.data.orders.paid)}</dd>
                        </div>
                        <div>
                          <dt>{t("orders.completed")}</dt>
                          <dd>
                            {formatNumber(analytics.data.orders.completed)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("orders.cancelled")}</dt>
                          <dd>
                            {formatNumber(analytics.data.orders.cancelled)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("orders.statusDisputed")}</dt>
                          <dd>
                            {formatNumber(analytics.data.orders.disputed)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("orders.statusRefundPending")}</dt>
                          <dd>
                            {formatNumber(analytics.data.orders.refund_pending)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("orders.statusRefunded")}</dt>
                          <dd>
                            {formatNumber(analytics.data.orders.refunded)}
                          </dd>
                        </div>
                      </dl>
                      <div className="admin-dashboard-money">
                        <div>
                          <span>{t("admin.netPaid")}</span>
                          <strong>
                            {formatToman(analytics.data.orders.net_paid_rial)}
                          </strong>
                        </div>
                        <div>
                          <span>{t("admin.refundsCompleted")}</span>
                          <strong>
                            {formatToman(
                              analytics.data.orders.refunds_completed_rial,
                            )}
                          </strong>
                        </div>
                      </div>
                    </section>

                    <section className="admin-dashboard-block">
                      <h3>{t("admin.listingsBreakdown")}</h3>
                      <dl className="admin-breakdown">
                        <div>
                          <dt>{t("listing.statusActive")}</dt>
                          <dd>
                            {formatNumber(analytics.data.listings.active)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("listing.statusReserved")}</dt>
                          <dd>
                            {formatNumber(analytics.data.listings.reserved)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("listing.statusSold")}</dt>
                          <dd>
                            {formatNumber(analytics.data.listings.sold)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("listing.statusRemoved")}</dt>
                          <dd>
                            {formatNumber(analytics.data.listings.removed)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("admin.openListingReports")}</dt>
                          <dd>
                            {formatNumber(
                              analytics.data.listings.open_reports,
                            )}
                          </dd>
                        </div>
                      </dl>
                    </section>

                    <section className="admin-dashboard-block">
                      <h3>{t("admin.catalog")}</h3>
                      <dl className="admin-breakdown">
                        <div>
                          <dt>{t("admin.books")}</dt>
                          <dd>
                            {formatNumber(analytics.data.catalog.books)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("admin.activeBooks")}</dt>
                          <dd>
                            {formatNumber(
                              analytics.data.catalog.active_books,
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("admin.editions")}</dt>
                          <dd>
                            {formatNumber(analytics.data.catalog.editions)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("admin.activeEditions")}</dt>
                          <dd>
                            {formatNumber(
                              analytics.data.catalog.active_editions,
                            )}
                          </dd>
                        </div>
                      </dl>
                    </section>
                  </div>
                </>
              ) : null}
            </>
          ) : null}

          {tab === "verifications" ? (
            <>
              <div className="admin-panel__head">
                <div>
                  <h2>{t("admin.verifications")}</h2>
                  <p>{t("admin.subtitle")}</p>
                </div>
                <Badge tone="ice">
                  {verifications.data ? formatNumber(verifications.data.count) : "…"}
                </Badge>
              </div>
              <InlineNotice tone="info" className="mb-2">
                {t("admin.documentPreviewHint")}
              </InlineNotice>
              {verifications.loading && !verifications.data ? <PageLoader /> : null}
              {verifications.error ? (
                <ErrorState
                  error={verifications.error}
                  onRetry={verifications.reload}
                />
              ) : null}
              {verifications.data && verifications.data.results.length === 0 ? (
                <EmptyState title={t("admin.noRows")} />
              ) : null}
              {verifications.data && verifications.data.results.length > 0 ? (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t("common.profile")}</th>
                        <th>{t("verification.title")}</th>
                        <th>{t("admin.date")}</th>
                        <th>{t("admin.photos")}</th>
                        <th>{t("admin.status")}</th>
                        <th>{t("admin.decision")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {verifications.data.results.map((entry) => (
                        <VerificationRow
                          key={entry.id}
                          entry={entry}
                          busy={docBusy === entry.id}
                          onOpenDocument={() => void openDocument(entry)}
                          onDecision={(next) =>
                            openDecision(
                              {
                                kind: "verification",
                                id: entry.id,
                                label: entry.full_name || entry.phone,
                              },
                              next,
                            )
                          }
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : null}

          {tab === "cancellations" ? (
            <>
              <div className="admin-panel__head">
                <div>
                  <h2>{t("admin.cancellations")}</h2>
                  <p>{t("orders.cancel")}</p>
                </div>
                <Badge tone="ice">
                  {cancellations.data ? formatNumber(cancellations.data.count) : "…"}
                </Badge>
              </div>
              {cancellations.loading && !cancellations.data ? <PageLoader /> : null}
              {cancellations.error ? (
                <ErrorState
                  error={cancellations.error}
                  onRetry={cancellations.reload}
                />
              ) : null}
              {cancellations.data && cancellations.data.results.length === 0 ? (
                <EmptyState title={t("admin.noRows")} />
              ) : null}
              {cancellations.data && cancellations.data.results.length > 0 ? (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t("admin.order")}</th>
                        <th>{t("admin.requestBy")}</th>
                        <th>{t("admin.previousStatus")}</th>
                        <th>{t("admin.reason")}</th>
                        <th>{t("admin.date")}</th>
                        <th>{t("admin.status")}</th>
                        <th>{t("admin.decision")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cancellations.data.results.map((entry) => (
                        <tr key={entry.id}>
                          <td>
                            <Link className="is-mono" to={`/orders/${entry.order_id}`}>
                              {entry.order_id.slice(0, 8)}…
                            </Link>
                          </td>
                          <td>
                            {entry.requested_by.display_name}
                            <div className="small muted">
                              #{entry.requested_by.id}
                            </div>
                          </td>
                          <td>{t(orderStatusKey(entry.previous_order_status))}</td>
                          <td style={{ maxWidth: 240 }}>
                            <span title={entry.reason}>{entry.reason}</span>
                          </td>
                          <td>{formatDateTime(entry.created_at)}</td>
                          <td>
                            <Badge tone={decisionTone(entry.status)} dot>
                              {t(decisionKey(entry.status))}
                            </Badge>
                          </td>
                          <td>
                            {entry.status === "PENDING" ? (
                              <div className="row">
                                <Button
                                  size="sm"
                                  variant="emerald"
                                  onClick={() =>
                                    openDecision(
                                      {
                                        kind: "cancellation",
                                        id: entry.id,
                                        label: entry.order_id.slice(0, 8),
                                      },
                                      "APPROVE",
                                    )
                                  }
                                >
                                  {t("admin.approve")}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="danger"
                                  onClick={() =>
                                    openDecision(
                                      {
                                        kind: "cancellation",
                                        id: entry.id,
                                        label: entry.order_id.slice(0, 8),
                                      },
                                      "REJECT",
                                    )
                                  }
                                >
                                  {t("admin.reject")}
                                </Button>
                              </div>
                            ) : (
                              <span className="small muted">
                                {entry.decision_reason || "—"}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : null}

          {tab === "payments" ? (
            <>
              <div className="admin-panel__head">
                <div>
                  <h2>{t("admin.payments")}</h2>
                  <p>{t("admin.paymentHint")}</p>
                </div>
                <Badge tone="ice">
                  {payments.data ? formatNumber(payments.data.count) : "…"}
                </Badge>
              </div>
              <InlineNotice tone="info" className="mb-2">
                {t("admin.paymentHint")}
              </InlineNotice>
              {payments.loading && !payments.data ? <PageLoader /> : null}
              {payments.error ? (
                <ErrorState error={payments.error} onRetry={payments.reload} />
              ) : null}
              {payments.data && payments.data.results.length === 0 ? (
                <EmptyState title={t("admin.noRows")} />
              ) : null}
              {payments.data && payments.data.results.length > 0 ? (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t("common.id")}</th>
                        <th>{t("admin.order")}</th>
                        <th>{t("common.buyer")}</th>
                        <th>{t("admin.amount")}</th>
                        <th>{t("admin.status")}</th>
                        <th>{t("admin.orderStatus")}</th>
                        <th>{t("admin.date")}</th>
                        <th>{t("admin.action")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.data.results.map((entry) => (
                        <tr key={entry.id}>
                          <td className="is-mono" title={entry.id}>
                            {entry.id.slice(0, 8)}…
                            <div className="small muted">{entry.provider}</div>
                          </td>
                          <td>
                            <Link className="is-mono" to={`/orders/${entry.order_id}`}>
                              {entry.order_id.slice(0, 8)}…
                            </Link>
                          </td>
                          <td>#{entry.buyer_id}</td>
                          <td>
                            <PriceDisplay rial={entry.amount_rial} size="sm" />
                          </td>
                          <td>
                            <PaymentBadge status={entry.status} />
                          </td>
                          <td>{t(orderStatusKey(entry.order_status))}</td>
                          <td>{formatDateTime(entry.created_at)}</td>
                          <td>
                            {entry.status === "VERIFIED" ||
                            entry.status === "REFUNDED" ||
                            entry.status === "PARTIALLY_REFUNDED" ? (
                              <span className="small muted">—</span>
                            ) : (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setVerifyError(null);
                                  setVerifyTarget(entry);
                                }}
                              >
                                {t("admin.verifyPayment")}
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : null}

          {tab === "requests" ? (
            <>
              <div className="admin-panel__head">
                <div>
                  <h2>{t("admin.requests")}</h2>
                  <p>{t("admin.noRows")}</p>
                </div>
                <Badge tone="ice">
                  {requests.data ? formatNumber(requests.data.count) : "…"}
                </Badge>
              </div>
              {requests.loading && !requests.data ? <PageLoader /> : null}
              {requests.error ? (
                <ErrorState error={requests.error} onRetry={requests.reload} />
              ) : null}
              {requests.data && requests.data.results.length === 0 ? (
                <EmptyState title={t("admin.noRows")} />
              ) : null}
              {requests.data && requests.data.results.length > 0 ? (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t("requests.bookTitle")}</th>
                        <th>{t("admin.requestBy")}</th>
                        <th>{t("requests.maxBudget")}</th>
                        <th>{t("admin.status")}</th>
                        <th>{t("admin.date")}</th>
                        <th>{t("requests.adminNote")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {requests.data.results.map((entry) => (
                        <tr key={entry.id}>
                          <td>
                            <strong>{entry.title}</strong>
                            <div className="small muted">
                              {entry.author || "—"}
                              {entry.isbn ? ` · ${entry.isbn}` : ""}
                            </div>
                          </td>
                          <td>#{entry.requester}</td>
                          <td>
                            {entry.max_budget_rial
                              ? formatToman(entry.max_budget_rial)
                              : t("requests.none")}
                          </td>
                          <td>
                            <Badge tone={requestStatusTone(entry.status)}>
                              {t(requestStatusKey(entry.status))}
                            </Badge>
                          </td>
                          <td>{formatDateTime(entry.created_at)}</td>
                          <td style={{ maxWidth: 220 }}>
                            {entry.admin_note || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : null}

          {tab === "settings" ? (
            <>
              <div className="admin-panel__head">
                <div>
                  <h2>{t("admin.settings")}</h2>
                  <p>{t("admin.settingsHint")}</p>
                </div>
                <Badge tone="warning">{t("admin.sensitive")}</Badge>
              </div>
              <InlineNotice tone="warning" className="mb-2">
                {t("admin.settingsHint")}
              </InlineNotice>
              {settings.loading && !settings.data ? <PageLoader /> : null}
              {settings.error ? (
                <ErrorState error={settings.error} onRetry={settings.reload} />
              ) : null}
              {settings.data ? (
                <SettingsPanel
                  data={settings.data}
                  onSaved={() => {
                    showToast({ message: t("admin.saved"), type: "success" });
                    settings.reload();
                  }}
                />
              ) : null}
            </>
          ) : null}

          {tab === "audit" ? (
            <>
              <div className="admin-panel__head">
                <div>
                  <h2>{t("admin.audit")}</h2>
                  <p>{t("admin.auditHint")}</p>
                </div>
                <Badge tone="ice">
                  {audit.data ? formatNumber(audit.data.count) : "…"}
                </Badge>
              </div>
              {audit.loading && !audit.data ? <PageLoader /> : null}
              {audit.error ? (
                <ErrorState error={audit.error} onRetry={audit.reload} />
              ) : null}
              {audit.data && audit.data.results.length === 0 ? (
                <EmptyState title={t("admin.auditEmpty")} />
              ) : null}
              {audit.data && audit.data.results.length > 0 ? (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t("admin.date")}</th>
                        <th>{t("admin.actor")}</th>
                        <th>{t("admin.action")}</th>
                        <th>{t("admin.entity")}</th>
                        <th>IP</th>
                        <th>Metadata</th>
                      </tr>
                    </thead>
                    <tbody>
                      {audit.data.results.map((entry) => (
                        <tr key={entry.id}>
                          <td>{formatDateTime(entry.created_at)}</td>
                          <td>
                            {entry.actor_phone ||
                              entry.actor?.display_name ||
                              "—"}
                          </td>
                          <td className="is-mono">{entry.action}</td>
                          <td>
                            {entry.entity_type}
                            <div className="small muted is-mono">
                              {entry.entity_id}
                            </div>
                          </td>
                          <td className="is-mono">{entry.ip_address || "—"}</td>
                          <td
                            className="is-mono"
                            title={JSON.stringify(entry.metadata)}
                          >
                            {metadataPreview(entry.metadata)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : null}

          {tab === "users" ? (
            <>
              <div className="admin-panel__head">
                <div>
                  <h2>{t("admin.users")}</h2>
                  <p>{t("admin.usersHint")}</p>
                </div>
                <Badge tone="ice">
                  {users.data ? formatNumber(users.data.count) : "…"}
                </Badge>
              </div>
              {users.loading && !users.data ? <PageLoader /> : null}
              {users.error ? (
                <ErrorState error={users.error} onRetry={users.reload} />
              ) : null}
              {users.data && users.data.results.length === 0 ? (
                <EmptyState title={t("admin.noRows")} />
              ) : null}
              {users.data && users.data.results.length > 0 ? (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t("common.profile")}</th>
                        <th>{t("auth.phone")}</th>
                        <th>{t("verification.title")}</th>
                        <th>{t("common.role")}</th>
                        <th>{t("admin.listings")}</th>
                        <th>{t("admin.joined")}</th>
                        <th>{t("admin.action")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.data.results.map((entry) => {
                        const isSelf = currentUser?.id === entry.id;
                        const protectedUser = isSelf || entry.is_superuser;
                        return (
                          <tr key={entry.id}>
                            <td>
                              <strong>{entry.full_name || "—"}</strong>
                              <div className="small muted">#{entry.id}</div>
                            </td>
                            <td className="is-mono">{entry.phone}</td>
                            <td>
                              <Badge
                                tone={profileStatusTone(entry.profile_status)}
                                dot
                              >
                                {t(profileStatusKey(entry.profile_status))}
                              </Badge>
                              <div className="small muted">
                                {entry.university || "—"}
                                {entry.student_number
                                  ? ` · ${entry.student_number}`
                                  : ""}
                              </div>
                            </td>
                            <td>
                              <Badge tone={entry.is_active ? "emerald" : "danger"}>
                                {entry.is_active
                                  ? t("admin.accountActive")
                                  : t("admin.accountSuspended")}
                              </Badge>
                              <div className="small muted">
                                {entry.is_staff
                                  ? t("admin.roleStaff")
                                  : t("admin.roleStudent")}
                              </div>
                            </td>
                            <td>
                              {formatNumber(entry.listings_count)}
                              <div className="small muted">
                                {t("admin.ordersCount")}:{" "}
                                {formatNumber(entry.orders_count)}
                              </div>
                            </td>
                            <td>{formatDateTime(entry.date_joined)}</td>
                            <td>
                              {protectedUser ? (
                                <span className="small muted">
                                  {t("admin.protectedAccount")}
                                </span>
                              ) : entry.is_active ? (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  onClick={() =>
                                    openModeration({
                                      kind: "user",
                                      id: entry.id,
                                      label: entry.full_name || entry.phone,
                                      action: "SUSPEND",
                                    })
                                  }
                                >
                                  {t("admin.suspend")}
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="emerald"
                                  onClick={() =>
                                    openModeration({
                                      kind: "user",
                                      id: entry.id,
                                      label: entry.full_name || entry.phone,
                                      action: "REACTIVATE",
                                    })
                                  }
                                >
                                  {t("admin.reactivate")}
                                </Button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : null}

          {tab === "listings" ? (
            <>
              <div className="admin-panel__head">
                <div>
                  <h2>{t("admin.listings")}</h2>
                  <p>{t("admin.listingsHint")}</p>
                </div>
                <Badge tone="ice">
                  {listings.data ? formatNumber(listings.data.count) : "…"}
                </Badge>
              </div>
              {listings.loading && !listings.data ? <PageLoader /> : null}
              {listings.error ? (
                <ErrorState error={listings.error} onRetry={listings.reload} />
              ) : null}
              {listings.data && listings.data.results.length === 0 ? (
                <EmptyState title={t("admin.noRows")} />
              ) : null}
              {listings.data && listings.data.results.length > 0 ? (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t("admin.book")}</th>
                        <th>{t("admin.seller")}</th>
                        <th>{t("admin.amount")}</th>
                        <th>{t("admin.status")}</th>
                        <th>{t("admin.openReports")}</th>
                        <th>{t("admin.date")}</th>
                        <th>{t("admin.action")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {listings.data.results.map((entry) => (
                        <tr key={entry.id}>
                          <td>
                            <strong>{entry.book_title}</strong>
                            <div className="small muted">
                              {entry.author} · #{entry.id}
                            </div>
                          </td>
                          <td>
                            {entry.seller.display_name || "—"}
                            <div className="small muted is-mono">
                              {entry.seller_phone}
                            </div>
                          </td>
                          <td>
                            <PriceDisplay rial={entry.price_rial} size="sm" />
                          </td>
                          <td>
                            <Badge tone={listingStatusTone(entry.status)} dot>
                              {t(listingStatusKey(entry.status))}
                            </Badge>
                          </td>
                          <td>
                            {entry.open_reports_count > 0 ? (
                              <Badge tone="warning">
                                {formatNumber(entry.open_reports_count)}
                              </Badge>
                            ) : (
                              <span className="small muted">—</span>
                            )}
                          </td>
                          <td>{formatDateTime(entry.created_at)}</td>
                          <td>
                            {entry.status === "REMOVED" ? (
                              <Button
                                size="sm"
                                variant="emerald"
                                onClick={() =>
                                  openModeration({
                                    kind: "listing",
                                    id: entry.id,
                                    label: entry.book_title,
                                    action: "RESTORE",
                                  })
                                }
                              >
                                {t("admin.restoreListing")}
                              </Button>
                            ) : entry.status === "RESERVED" ||
                              entry.status === "SOLD" ? (
                              <span
                                className="small muted"
                                title={t("admin.orderLockedListing")}
                              >
                                {t("admin.orderLockedShort")}
                              </span>
                            ) : (
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() =>
                                  openModeration({
                                    kind: "listing",
                                    id: entry.id,
                                    label: entry.book_title,
                                    action: "REMOVE",
                                  })
                                }
                              >
                                {t("admin.removeListing")}
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : null}

          {tab === "reports" ? (
            <>
              <div className="admin-panel__head">
                <div>
                  <h2>{t("admin.reports")}</h2>
                  <p>{t("admin.reportsHint")}</p>
                </div>
                <Badge tone="ice">
                  {reports.data ? formatNumber(reports.data.count) : "…"}
                </Badge>
              </div>
              {reports.loading && !reports.data ? <PageLoader /> : null}
              {reports.error ? (
                <ErrorState error={reports.error} onRetry={reports.reload} />
              ) : null}
              {reports.data && reports.data.results.length === 0 ? (
                <EmptyState title={t("admin.noRows")} />
              ) : null}
              {reports.data && reports.data.results.length > 0 ? (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t("admin.book")}</th>
                        <th>{t("admin.reporter")}</th>
                        <th>{t("admin.reportReason")}</th>
                        <th>{t("admin.reportDetails")}</th>
                        <th>{t("admin.status")}</th>
                        <th>{t("admin.date")}</th>
                        <th>{t("admin.action")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reports.data.results.map((entry) => (
                        <tr key={entry.id}>
                          <td>
                            <strong>{entry.listing.book_title}</strong>
                            <div className="small muted">
                              #{entry.listing.id} ·{" "}
                              {t(listingStatusKey(entry.listing.status))}
                            </div>
                          </td>
                          <td>
                            {entry.reporter.display_name || "—"}
                            <div className="small muted">
                              #{entry.reporter.id}
                            </div>
                          </td>
                          <td>{t(reportReasonKey(entry.reason))}</td>
                          <td style={{ maxWidth: 260 }}>
                            <span title={entry.description}>
                              {entry.description || "—"}
                            </span>
                            {entry.admin_note ? (
                              <div className="small muted">
                                {t("admin.adminNote")}: {entry.admin_note}
                              </div>
                            ) : null}
                          </td>
                          <td>
                            <Badge tone={reportStatusTone(entry.status)} dot>
                              {t(reportStatusKey(entry.status))}
                            </Badge>
                          </td>
                          <td>{formatDateTime(entry.created_at)}</td>
                          <td>
                            {entry.status !== "OPEN" ? (
                              <span className="small muted">
                                {entry.reviewed_at
                                  ? formatDateTime(entry.reviewed_at)
                                  : "—"}
                              </span>
                            ) : (
                              <div className="row">
                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={
                                    entry.listing.status === "RESERVED" ||
                                    entry.listing.status === "SOLD"
                                  }
                                  title={
                                    entry.listing.status === "RESERVED" ||
                                    entry.listing.status === "SOLD"
                                      ? t("admin.orderLockedListing")
                                      : undefined
                                  }
                                  onClick={() =>
                                    openModeration({
                                      kind: "report",
                                      id: entry.id,
                                      label: entry.listing.book_title,
                                      action: "REMOVE",
                                    })
                                  }
                                >
                                  {t("admin.removeListing")}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    openModeration({
                                      kind: "report",
                                      id: entry.id,
                                      label: entry.listing.book_title,
                                      action: "DISMISS",
                                    })
                                  }
                                >
                                  {t("admin.dismissReport")}
                                </Button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      <Modal
        open={Boolean(decision)}
        onClose={() => setDecision(null)}
        title={
          decision?.decision === "APPROVE"
            ? t("admin.approve")
            : t("admin.reject")
        }
        description={decision?.label}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDecision(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant={decision?.decision === "APPROVE" ? "primary" : "danger"}
              loading={decisionBusy}
              onClick={() => void submitDecision()}
            >
              {t("admin.decide")}
            </Button>
          </>
        }
      >
        <div className="stack">
          <Badge tone={decision?.decision === "APPROVE" ? "emerald" : "danger"}>
            {decision?.decision === "APPROVE"
              ? t("admin.approve")
              : t("admin.reject")}
          </Badge>
          <TextArea
            label={t("admin.reviewNote")}
            hint={t("common.optional")}
            value={decisionNote}
            onChange={(event) => setDecisionNote(event.target.value)}
            rows={3}
          />
          {decisionError ? (
            <InlineNotice tone="danger">{decisionError}</InlineNotice>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={Boolean(verifyTarget)}
        onClose={() => setVerifyTarget(null)}
        title={t("admin.verifyPayment")}
        description={verifyTarget?.id}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setVerifyTarget(null)}>
              {t("common.close")}
            </Button>
            <Button loading={verifyBusy} onClick={() => void submitVerifyPayment()}>
              {t("admin.verifyPayment")}
            </Button>
          </>
        }
      >
        <div className="stack">
          <p>{t("admin.verifyConfirm")}</p>
          {verifyTarget ? (
            <div className="info-list">
              <div className="info-list__row">
                <dt>{t("admin.order")}</dt>
                <dd className="is-mono">{verifyTarget.order_id}</dd>
              </div>
              <div className="info-list__row">
                <dt>{t("admin.amount")}</dt>
                <dd>
                  <PriceDisplay rial={verifyTarget.amount_rial} size="sm" />
                </dd>
              </div>
              <div className="info-list__row">
                <dt>{t("admin.status")}</dt>
                <dd>
                  <PaymentBadge status={verifyTarget.status} />
                </dd>
              </div>
            </div>
          ) : null}
          <InlineNotice tone="info">{t("admin.paymentHint")}</InlineNotice>
          {verifyError ? <InlineNotice tone="danger">{verifyError}</InlineNotice> : null}
        </div>
      </Modal>

      <Modal
        open={Boolean(moderation)}
        onClose={() => setModeration(null)}
        title={
          moderation
            ? t(moderationActionKey(moderation.action))
            : t("admin.action")
        }
        description={moderation?.label}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModeration(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant={
                moderation?.action === "SUSPEND" ||
                moderation?.action === "REMOVE"
                  ? "danger"
                  : moderation?.action === "DISMISS"
                    ? "secondary"
                    : "emerald"
              }
              loading={moderationBusy}
              disabled={!moderationNote.trim()}
              onClick={() => void submitModeration()}
            >
              {moderation
                ? t(moderationActionKey(moderation.action))
                : t("admin.confirmModeration")}
            </Button>
          </>
        }
      >
        <div className="stack">
          <TextArea
            label={t("admin.moderationNote")}
            hint={t("admin.moderationNoteHint")}
            value={moderationNote}
            onChange={(event) => setModerationNote(event.target.value)}
            rows={3}
          />
          <InlineNotice tone="warning">
            {t("admin.moderationHint")}
          </InlineNotice>
          {moderationError ? (
            <InlineNotice tone="danger">{moderationError}</InlineNotice>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={Boolean(docPreview)}
        onClose={closeDocument}
        title={docPreview?.name ?? t("admin.viewDocument")}
        size="lg"
        closeLabel={t("common.close")}
        footer={
          <Button variant="ghost" onClick={closeDocument}>
            {t("common.close")}
          </Button>
        }
      >
        {docPreview ? (
          <div className="document-preview">
            {docPreview.type.startsWith("image/") ? (
              <img src={docPreview.url} alt={docPreview.name} />
            ) : docPreview.type === "application/pdf" ? (
              <iframe src={docPreview.url} title={docPreview.name} />
            ) : (
              <a href={docPreview.url} download={docPreview.name} className="btn btn--secondary">
                {t("admin.downloadDocument")}
              </a>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function PaymentBadge({ status }: { status: PaymentStatus }) {
  const { t } = useI18n();
  return (
    <Badge tone={paymentStatusTone(status)} dot>
      {t(paymentStatusKey(status))}
    </Badge>
  );
}

function VerificationRow({
  entry,
  busy,
  onOpenDocument,
  onDecision,
}: {
  entry: AdminVerification;
  busy: boolean;
  onOpenDocument: () => void;
  onDecision: (decision: "APPROVE" | "REJECT") => void;
}) {
  const { t, formatDateTime, formatNumber } = useI18n();
  return (
    <tr>
      <td>
        <strong>{entry.full_name || entry.phone}</strong>
        <div className="small muted">{entry.phone}</div>
      </td>
      <td>
        {entry.university || "—"}
        <div className="small muted">
          {entry.student_number || "—"}
        </div>
      </td>
      <td>{formatDateTime(entry.submitted_at)}</td>
      <td>
        {entry.document ? (
          <>
            <span title={entry.document.original_name}>
              {entry.document.original_name}
            </span>
            <div className="small muted">
              {formatNumber(Math.round(entry.document.size / 1024))} KB
            </div>
            <Button
              size="sm"
              variant="ghost"
              loading={busy}
              onClick={onOpenDocument}
            >
              {t("admin.viewDocument")}
            </Button>
          </>
        ) : (
          t("common.notAvailable")
        )}
      </td>
      <td>
        <Badge tone={decisionTone(entry.status)} dot>
          {t(decisionKey(entry.status))}
        </Badge>
      </td>
      <td>
        {entry.status === "PENDING" ? (
          <div className="row">
            <Button size="sm" variant="emerald" onClick={() => onDecision("APPROVE")}>
              {t("admin.approve")}
            </Button>
            <Button size="sm" variant="danger" onClick={() => onDecision("REJECT")}>
              {t("admin.reject")}
            </Button>
          </div>
        ) : (
          <span className="small muted">{entry.admin_note || "—"}</span>
        )}
      </td>
    </tr>
  );
}

function SettingsPanel({
  data,
  onSaved,
}: {
  data: AdminSettings;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  if (data.settings.length === 0) {
    return <EmptyState title={t("admin.noRows")} />;
  }
  return (
    <div className="admin-settings">
      {data.settings.map((setting) => (
        <SettingRow key={setting.key} setting={setting} onSaved={onSaved} />
      ))}
    </div>
  );
}

function SettingRow({
  setting,
  onSaved,
}: {
  setting: AdminSettings["settings"][number];
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const initial =
    setting.value === null ? "" : typeof setting.value === "string"
      ? setting.value
      : String(setting.value);
  const [draft, setDraft] = useState(initial);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isBoolean = typeof setting.value === "boolean";
  const isNumber =
    setting.value === null || typeof setting.value === "number";

  const save = async () => {
    setError(null);
    if (setting.is_sensitive && !reason.trim()) {
      setError(t("admin.reason"));
      return;
    }
    let parsed: unknown;
    if (isBoolean) {
      parsed = draft === "true";
    } else if (isNumber) {
      if (!draft.trim()) {
        parsed = null;
      } else {
        const numeric = Number(draft);
        if (!Number.isInteger(numeric)) {
          setError(t("admin.settingInvalid"));
          return;
        }
        parsed = numeric;
      }
    } else {
      parsed = draft;
    }
    setSaving(true);
    try {
      await adminApi.updateSetting(setting.key, parsed, reason.trim());
      setReason("");
      onSaved();
    } catch (caught) {
      setError(errorText(caught, t));
      showToast({ message: errorText(caught, t), type: "error" });
    } finally {
      setSaving(false);
    }
  };

  const displayDefault =
    setting.default === null
      ? "—"
      : typeof setting.default === "boolean"
        ? setting.default
          ? t("common.on")
          : t("common.off")
        : String(setting.default);

  return (
    <div className="setting-row">
      <div className="setting-row__body">
        <div className="setting-row__key">
          {setting.key}
          {setting.is_sensitive ? (
            <Badge tone="warning" className="ms-1">
              {t("admin.sensitive")}
            </Badge>
          ) : null}
        </div>
        <p className="setting-row__desc">{setting.description}</p>
        <p className="setting-row__desc">
          {t("admin.default")}: <span className="is-mono">{displayDefault}</span>
          {setting.updated_at ? (
            <>
              {" · "}
              {t("admin.updatedAt")}: {setting.updated_at}
            </>
          ) : null}
        </p>
        {setting.is_sensitive ? (
          <TextField
            label={t("admin.reason")}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            required
          />
        ) : null}
        {error ? <InlineNotice tone="danger">{error}</InlineNotice> : null}
      </div>
      <div className="setting-row__value">
        {isBoolean ? (
          <SelectField
            aria-label={setting.key}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          >
            <option value="true">{t("common.on")}</option>
            <option value="false">{t("common.off")}</option>
          </SelectField>
        ) : (
          <TextField
            aria-label={setting.key}
            inputDir="ltr"
            inputMode={isNumber ? "numeric" : undefined}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            hint={
              isNumber && setting.value === null
                ? t("common.optional")
                : undefined
            }
          />
        )}
        <Button
          size="sm"
          className="mt-1"
          loading={saving}
          disabled={draft === initial && reason.trim().length === 0}
          onClick={() => void save()}
        >
          {t("admin.saveSetting")}
        </Button>
      </div>
    </div>
  );
}

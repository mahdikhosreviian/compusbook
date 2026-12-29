import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { notificationsApi } from "../api/endpoints";
import type { Notification, NotificationType } from "../api/types";
import { useApiResource } from "../hooks/useApiResource";
import { usePageMeta } from "../hooks/useUtilities";
import { useI18n } from "../i18n/I18nContext";
import { useNotifications } from "../context/NotificationsContext";
import { useToast } from "../context/ToastContext";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Pagination } from "../components/ui/Pagination";
import { EmptyState, ErrorState, InlineNotice, PageLoader } from "../components/ui/States";
import { errorText } from "../lib/errors";
import {
  IconAlert,
  IconBell,
  IconPackage,
  IconShield,
  IconWallet,
} from "../components/Icons";

type Filter = "ALL" | NotificationType;

const PAGE_SIZE = 20;

const FILTERS: Array<{ value: Filter; key: string }> = [
  { value: "ALL", key: "notifications.filterAll" },
  { value: "ORDER", key: "notifications.filterOrder" },
  { value: "PAYMENT", key: "notifications.filterPayment" },
  { value: "REFUND", key: "notifications.filterRefund" },
  { value: "DISPUTE", key: "notifications.filterDispute" },
  { value: "SETTLEMENT", key: "notifications.filterSettlement" },
  { value: "VERIFICATION", key: "notifications.filterVerification" },
  { value: "SECURITY", key: "notifications.filterSecurity" },
];

function typeIcon(type: NotificationType) {
  switch (type) {
    case "ORDER":
      return <IconPackage size={18} />;
    case "PAYMENT":
    case "REFUND":
    case "SETTLEMENT":
      return <IconWallet size={18} />;
    case "DISPUTE":
      return <IconAlert size={18} />;
    case "VERIFICATION":
    case "SECURITY":
      return <IconShield size={18} />;
    default:
      return <IconBell size={18} />;
  }
}

function notificationLink(notification: Notification): string | null {
  const orderId = notification.metadata?.order_id;
  if (typeof orderId === "string" && orderId) return `/orders/${orderId}`;
  const verificationId = notification.metadata?.verification_request_id;
  if (verificationId !== undefined && verificationId !== null) return "/verification";
  return null;
}

export default function NotificationsPage() {
  const { t, formatRelative } = useI18n();
  const { decrementUnread, setUnread, refreshUnread } = useNotifications();
  const { showToast } = useToast();
  const navigate = useNavigate();
  usePageMeta(t("notifications.title"), t("notifications.subtitle"));

  const [filter, setFilter] = useState<Filter>("ALL");
  const [page, setPage] = useState(1);
  const [markingAll, setMarkingAll] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const resource = useApiResource(
    () =>
      notificationsApi.list({
        type: filter === "ALL" ? undefined : filter,
        page,
        page_size: PAGE_SIZE,
      }),
    [filter, page],
  );

  useEffect(() => {
    setPage(1);
  }, [filter]);

  const openNotification = async (notification: Notification) => {
    setActionError(null);
    try {
      if (!notification.read_at) {
        await notificationsApi.markRead(notification.id);
        decrementUnread(1);
        resource.reload();
      }
      const target = notificationLink(notification);
      if (target) navigate(target);
    } catch (error) {
      setActionError(errorText(error, t));
    }
  };

  const markAll = async () => {
    setMarkingAll(true);
    setActionError(null);
    try {
      const result = await notificationsApi.markAllRead();
      setUnread(0);
      showToast({
        message: t("notifications.markedAll", { count: result.marked_read }),
        type: "success",
      });
      resource.reload();
      await refreshUnread();
    } catch (error) {
      setActionError(errorText(error, t));
    } finally {
      setMarkingAll(false);
    }
  };

  const list = resource.data?.results ?? [];

  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__copy">
          <span className="eyebrow">{t("common.account")}</span>
          <h1>{t("notifications.title")}</h1>
          <p>{t("notifications.subtitle")}</p>
        </div>
        <div className="page-head__actions">
          <Button
            variant="secondary"
            size="sm"
            loading={markingAll}
            onClick={() => void markAll()}
            disabled={list.every((entry) => entry.read_at)}
          >
            {t("notifications.markAll")}
          </Button>
        </div>
      </div>

      <div className="orders-tabs" role="tablist" aria-label={t("notifications.title")}>
        {FILTERS.map((entry) => (
          <button
            key={entry.value}
            type="button"
            role="tab"
            aria-selected={filter === entry.value}
            className={filter === entry.value ? "is-active" : undefined}
            onClick={() => setFilter(entry.value)}
          >
            {t(entry.key)}
          </button>
        ))}
      </div>

      <InlineNotice tone="warning" className="mb-2">
        {t("notifications.pushMissing")}
      </InlineNotice>

      {actionError ? (
        <InlineNotice tone="danger" className="mb-2">
          {actionError}
        </InlineNotice>
      ) : null}

      {resource.loading && !resource.data ? <PageLoader /> : null}
      {resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : null}

      {!resource.loading && !resource.error && list.length === 0 ? (
        <EmptyState
          title={t("notifications.empty")}
          text={t("notifications.emptyHint")}
          icon={<IconBell size={28} />}
        />
      ) : null}

      {list.length > 0 ? (
        <>
          <div className="notification-list">
            {list.map((notification) => {
              const link = notificationLink(notification);
              return (
                <button
                  type="button"
                  key={notification.id}
                  className={`notification-item${notification.read_at ? "" : " is-unread"}`}
                  onClick={() => void openNotification(notification)}
                >
                  <span className="notification-item__icon" aria-hidden="true">
                    {typeIcon(notification.type)}
                  </span>
                  <span className="notification-item__body">
                    <span className="notification-item__title">
                      {notification.title}
                      {!notification.read_at ? (
                        <span className="notification-item__dot" aria-label={t("notifications.unread")} />
                      ) : null}
                    </span>
                    {notification.body ? (
                      <span className="notification-item__text">{notification.body}</span>
                    ) : null}
                    <span className="notification-item__time">
                      {formatRelative(notification.created_at)}
                    </span>
                  </span>
                  {link ? (
                    <Badge tone="ice">{t("notifications.open")}</Badge>
                  ) : (
                    <Badge tone="muted">{notification.type}</Badge>
                  )}
                </button>
              );
            })}
          </div>
          {resource.data ? (
            <Pagination
              page={page}
              count={resource.data.count}
              pageSize={PAGE_SIZE}
              onChange={setPage}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

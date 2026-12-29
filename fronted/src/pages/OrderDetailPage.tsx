import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { ordersApi } from "../api/endpoints";

import { useApiResource } from "../hooks/useApiResource";
import { useCountdown, usePageMeta } from "../hooks/useUtilities";
import { useI18n } from "../i18n/I18nContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { BookCover } from "../components/catalog/BookCover";
import { Badge, PriceDisplay, StudentVerifiedBadge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { TextArea } from "../components/ui/Field";
import { Modal } from "../components/ui/Modal";
import {
  EmptyState,
  ErrorState,
  InlineNotice,
  PageLoader,
  type NoticeTone,
} from "../components/ui/States";
import { errorText } from "../lib/errors";
import {
  canBuyerPay,
  canConfirmDelivery,
  canRequestCancellation,
  orderStatusKey,
  orderStatusTone,
  paymentStatusKey,
  paymentStatusTone,
} from "../lib/orderStatus";
import {
  IconAlert,
  IconArrowLeft,
  IconBook,
  IconCheck,
  IconClock,
  IconPackage,
  IconShield,
  IconWallet,
} from "../components/Icons";

type PaymentMessage = { tone: NoticeTone; title: string; text: string };

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, locale, formatDate, formatDateTime, formatToman, formatNumber } = useI18n();
  const { user } = useAuth();
  const { showToast } = useToast();
  usePageMeta(t("orders.detailTitle"), t("orders.subtitle"));

  const resource = useApiResource(
    () => ordersApi.detail(id as string),
    [id],
    Boolean(id),
  );
  const order = resource.data;

  const [paying, setPaying] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState<PaymentMessage | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmNote, setConfirmNote] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const deadline =
    order?.kind === "SUPPLIED"
      ? order.quote_expires_at
      : order?.reservation_expires_at ?? null;
  const countdown = useCountdown(
    deadline,
    Boolean(deadline) && order?.status === "AWAITING_PAYMENT",
  );

  if (resource.loading && !order) {
    return (
      <div className="container page">
        <PageLoader />
      </div>
    );
  }

  if (resource.error) {
    if (resource.error instanceof ApiError && resource.error.status === 404) {
      return (
        <div className="container page">
          <EmptyState
            title={t("orders.notFound")}
            text={t("error.notFound")}
            icon={<IconPackage size={28} />}
            action={
              <Link className="btn btn--primary btn--sm" to="/orders">
                {t("orders.backToOrders")}
              </Link>
            }
          />
        </div>
      );
    }
    return (
      <div className="container page">
        <ErrorState error={resource.error} onRetry={resource.reload} />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="container page">
        <EmptyState
          title={t("orders.notFound")}
          text={t("error.notFound")}
          action={
            <Link className="btn btn--primary btn--sm" to="/orders">
              {t("orders.backToOrders")}
            </Link>
          }
        />
      </div>
    );
  }

  const isBuyer = Boolean(user && order.buyer.id === user.id);
  const isSeller = Boolean(user && order.seller?.id === user.id);
  const counterpartPhone = isBuyer
    ? order.seller_phone
    : isSeller
      ? order.buyer_phone
      : null;
  const contactNotice =
    order.kind === "SUPPLIED" && isBuyer
      ? t("orders.supportSeller")
      : t("orders.contactUnavailable");
  const waitingForActivePayment =
    order.status === "AWAITING_PAYMENT" &&
    (order.payment_status === "INITIATED" ||
      order.payment_status === "INITIATION_UNKNOWN" ||
      order.payment_status === "PENDING");

  const payOrder = async () => {
    setPaying(true);
    setPaymentMessage(null);
    try {
      const payment = await ordersApi.initiatePayment(order.id);
      if (payment.checkout_url) {
        window.location.assign(payment.checkout_url);
        return;
      }
      resource.reload();
      const finalized =
        payment.status === "VERIFIED" ||
        payment.status === "LATE_SUCCESS" ||
        payment.status === "REFUNDED";
      setPaymentMessage({
        tone: finalized ? "success" : "warning",
        title: t("orders.paymentStatus"),
        text: finalized ? t(paymentStatusKey(payment.status)) : t("orders.paymentRetryNote"),
      });
    } catch (error) {
      resource.reload();
      setPaymentMessage({
        tone: "danger",
        title: t("orders.cannotPay"),
        text: errorText(error, t),
      });
    } finally {
      setPaying(false);
    }
  };

  const submitCancellation = async () => {
    if (!cancelReason.trim()) {
      setCancelError(t("error.fieldRequired"));
      return;
    }
    setCancelBusy(true);
    setCancelError(null);
    try {
      const result = await ordersApi.cancelRequest(order.id, cancelReason.trim());
      setCancelOpen(false);
      setCancelReason("");
      showToast({
        message:
          result.cancellation_request === null
            ? t("orders.cancelImmediate")
            : t("orders.cancelReview"),
        type: "success",
      });
      resource.reload();
    } catch (error) {
      setCancelError(errorText(error, t));
    } finally {
      setCancelBusy(false);
    }
  };

  const submitConfirmation = async () => {
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      await ordersApi.confirmDelivery(order.id, confirmNote.trim());
      setConfirmOpen(false);
      setConfirmNote("");
      showToast({ message: t("orders.confirmDone"), type: "success" });
      resource.reload();
    } catch (error) {
      setConfirmError(errorText(error, t));
    } finally {
      setConfirmBusy(false);
    }
  };

  const timeline: Array<{ key: string; label: string; at: string }> = [];
  if (order.created_at) {
    timeline.push({
      key: "created",
      label: t("orders.created"),
      at: order.created_at,
    });
  }
  if (order.reserved_at) {
    timeline.push({ key: "reserved", label: t("orders.reserved"), at: order.reserved_at });
  }
  if (order.paid_at) {
    timeline.push({ key: "paid", label: t("orders.paid"), at: order.paid_at });
  }
  if (order.ready_for_handover_at) {
    timeline.push({
      key: "ready",
      label: t("orders.ready"),
      at: order.ready_for_handover_at,
    });
  }
  if (order.completed_at) {
    timeline.push({
      key: "completed",
      label: t("orders.completed"),
      at: order.completed_at,
    });
  }
  if (order.cancelled_at) {
    timeline.push({
      key: "cancelled",
      label: t("orders.cancelled"),
      at: order.cancelled_at,
    });
  }
  if (order.expired_at) {
    timeline.push({ key: "expired", label: t("orders.expired"), at: order.expired_at });
  }
  if (order.refunded_at) {
    timeline.push({
      key: "refunded",
      label: t("orders.refundedAt"),
      at: order.refunded_at,
    });
  }
  timeline.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  const formatRemaining = (seconds: number) => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const rest = seconds % 60;
    const two = (value: number) =>
      new Intl.NumberFormat(locale, {
        minimumIntegerDigits: 2,
        useGrouping: false,
      }).format(value);
    return `${two(hours)}:${two(minutes)}:${two(rest)}`;
  };

  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__copy">
          <span className="eyebrow">{t("orders.detailTitle")}</span>
          <h1>{t("orders.orderNumber", { id: order.id.slice(0, 8) })}</h1>
          <p>
            {formatDateTime(order.created_at)} ·{" "}
            {order.kind === "C2C" ? t("orders.kindC2C") : t("orders.kindSupplied")}
          </p>
        </div>
        <div className="page-head__actions">
          <Button
            variant="ghost"
            size="sm"
            iconStart={<IconArrowLeft size={15} />}
            onClick={() => resource.reload()}
          >
            {t("common.retry")}
          </Button>
          <Link className="btn btn--secondary btn--sm" to="/orders">
            {t("orders.backToOrders")}
          </Link>
        </div>
      </div>

      <div className="row mb-2">
        <Badge tone={orderStatusTone(order.status)} dot>
          {t(orderStatusKey(order.status))}
        </Badge>
        <Badge tone="neutral">
          {order.kind === "C2C" ? t("orders.kindC2C") : t("orders.kindSupplied")}
        </Badge>
        {order.payment_status ? (
          <Badge tone={paymentStatusTone(order.payment_status)}>
            {t(paymentStatusKey(order.payment_status))}
          </Badge>
        ) : (
          <Badge tone="muted">{t("orders.noPayment")}</Badge>
        )}
        <span className="small muted">
          {isBuyer
            ? t("orders.buyerPanelHint")
            : isSeller
              ? t("orders.sellerPanelHint")
              : t("common.role")}
        </span>
      </div>

      <div className="order-detail-grid">
        <div className="stack">
          <section className="account-card">
            <h2>{t("orders.timeline")}</h2>
            <p>{t("orders.timelineHint")}</p>
            {timeline.length > 0 ? (
              <ol className="order-timeline">
                {timeline.map((entry, index) => (
                  <li
                    key={entry.key}
                    className={
                      index === timeline.length - 1 ? "is-current" : "is-done"
                    }
                  >
                    <span className="order-timeline__dot" aria-hidden="true">
                      {index === timeline.length - 1 ? (
                        <IconClock size={11} />
                      ) : (
                        <IconCheck size={11} />
                      )}
                    </span>
                    <span className="order-timeline__body">
                      <span className="order-timeline__label">{entry.label}</span>
                      <span className="order-timeline__date">
                        {formatDateTime(entry.at)}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <InlineNotice tone="info">{t("orders.timelineHint")}</InlineNotice>
            )}

            {order.status === "CANCELLATION_REVIEW" ? (
              <InlineNotice tone="warning" className="mt-2">
                {t("orders.cancelReview")}
              </InlineNotice>
            ) : null}
            {order.status === "COMPLETED" ? (
              <InlineNotice tone="info" className="mt-2">
                {t("orders.completedNoCancel")}
              </InlineNotice>
            ) : null}
            {order.status === "CANCELLED" || order.status === "EXPIRED" ? (
              <InlineNotice tone="warning" className="mt-2">
                {order.status === "CANCELLED" ? t("orders.cancelled") : t("orders.expired")}
              </InlineNotice>
            ) : null}
          </section>

          <section className="account-card">
            <h2>{t("orders.items")}</h2>
            <div className="order-card">
              <div className="order-card__body">
                <span className="order-card__cover" aria-hidden="true">
                  <BookCover title={order.item.title_snapshot || t("orders.unknownItem")} />
                </span>
                <div>
                  <h3 className="order-card__title">
                    {order.item.title_snapshot || t("orders.unknownItem")}
                  </h3>
                  <p className="order-card__meta">
                    {t("common.seller")}:{" "}
                    {order.seller?.display_name ?? t("orders.kindSupplied")} ·{" "}
                    {t("orders.deliveryInPerson")}
                  </p>
                  <p className="order-card__meta">
                    ×{formatNumber(order.item.quantity)}
                  </p>
                </div>
                <div className="order-card__side">
                  <PriceDisplay rial={order.item.unit_price_rial} size="md" />
                </div>
              </div>
              <div className="order-card__foot">
                <span className="small muted">
                  {order.item.listing_id
                    ? `#${order.item.listing_id}`
                    : order.item.sourcing_offer_id
                      ? `#${order.item.sourcing_offer_id}`
                      : ""}
                </span>
                {order.item.listing_id ? (
                  <Link
                    className="btn btn--ghost btn--sm"
                    to={`/listings/${order.item.listing_id}`}
                  >
                    {t("seller.viewPublic")}
                  </Link>
                ) : null}
              </div>
            </div>
          </section>

          <section className="account-card">
            <h2>{t("orders.payment")}</h2>
            <div className="info-list">
              <div className="info-list__row">
                <dt>{t("orders.items")}</dt>
                <dd>{formatToman(order.item_price_rial)}</dd>
              </div>
              {order.commission ? (
                <div className="info-list__row">
                  <dt>{t("orders.commission")}</dt>
                  <dd>{formatToman(order.commission.amount_rial)}</dd>
                </div>
              ) : null}
              {order.shipping_fee_rial > 0 ? (
                <div className="info-list__row">
                  <dt>{t("orders.shipping")}</dt>
                  <dd>{formatToman(order.shipping_fee_rial)}</dd>
                </div>
              ) : null}
              <div className="info-list__row">
                <dt>{t("orders.total")}</dt>
                <dd>{formatToman(order.total_amount_rial)}</dd>
              </div>
              <div className="info-list__row">
                <dt>{t("orders.paymentStatus")}</dt>
                <dd>
                  {order.payment_status
                    ? t(paymentStatusKey(order.payment_status))
                    : t("orders.noPayment")}
                </dd>
              </div>
            </div>

            {order.status === "AWAITING_PAYMENT" && deadline ? (
              <div className="status-strip mt-2">
                <IconClock size={17} />
                <div>
                  <strong>
                    {order.kind === "SUPPLIED" ? t("orders.quoteExpires") : t("orders.reservationLeft")}
                  </strong>
                  <div>
                    {countdown.expired
                      ? t("orders.expiredReservation")
                      : formatRemaining(countdown.secondsLeft)}
                    {" · "}
                    {formatDateTime(deadline)}
                  </div>
                </div>
              </div>
            ) : null}

            {waitingForActivePayment ? (
              <InlineNotice tone="warning" className="mt-2">
                {t("orders.paymentRetryNote")}
              </InlineNotice>
            ) : null}

            {paymentMessage ? (
              <InlineNotice
                tone={paymentMessage.tone}
                title={paymentMessage.title}
                className="mt-2"
              >
                {paymentMessage.text}
              </InlineNotice>
            ) : null}

            <div className="form-actions">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => resource.reload()}
                loading={resource.loading}
              >
                {t("orders.refreshStatus")}
              </Button>

              {canRequestCancellation(order.status) && (isBuyer || isSeller) ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setCancelError(null);
                    setCancelOpen(true);
                  }}
                >
                  {t("orders.cancel")}
                </Button>
              ) : null}

              {isBuyer && canConfirmDelivery(order) ? (
                <Button
                  variant="emerald"
                  size="sm"
                  iconStart={<IconCheck size={15} />}
                  onClick={() => {
                    setConfirmError(null);
                    setConfirmOpen(true);
                  }}
                >
                  {t("orders.confirmDelivery")}
                </Button>
              ) : null}

              {isBuyer && canBuyerPay(order) ? (
                <Button
                  size="sm"
                  loading={paying}
                  disabled={countdown.expired}
                  iconStart={<IconWallet size={15} />}
                  onClick={() => void payOrder()}
                >
                  {paying ? t("orders.paying") : t("orders.payNow")}
                </Button>
              ) : null}
            </div>
            {isBuyer && order.status === "AWAITING_PAYMENT" && countdown.expired ? (
              <InlineNotice tone="warning" className="mt-2" icon={<IconAlert size={18} />}>
                {t("orders.expiredReservation")}
              </InlineNotice>
            ) : null}
            {!isBuyer && order.status === "AWAITING_PAYMENT" ? (
              <InlineNotice tone="info" className="mt-2">
                {t("orders.cannotPay")}
              </InlineNotice>
            ) : null}
          </section>
        </div>

        <aside className="stack">
          <section className="account-card">
            <h2>{t("orders.detailTitle")}</h2>
            <div className="info-list">
              <div className="info-list__row">
                <dt>{t("common.id")}</dt>
                <dd className="is-mono" style={{ direction: "ltr" }}>
                  {order.id}
                </dd>
              </div>
              <div className="info-list__row">
                <dt>{t("common.status")}</dt>
                <dd>{t(orderStatusKey(order.status))}</dd>
              </div>
              <div className="info-list__row">
                <dt>{t("orders.deliveryInPerson")}</dt>
                <dd>{order.delivery_method}</dd>
              </div>
              <div className="info-list__row">
                <dt>{t("orders.total")}</dt>
                <dd>{formatToman(order.total_amount_rial)}</dd>
              </div>
            </div>
          </section>

          <section className="account-card">
            <h2>{t("common.buyer")}</h2>
            <div className="history-item">
              <span className="account-quick__icon" aria-hidden="true">
                {order.buyer.display_name.slice(0, 2).toUpperCase()}
              </span>
              <span className="history-item__body">
                <span className="history-item__title">{order.buyer.display_name}</span>
                <span className="history-item__meta">
                  <StudentVerifiedBadge verified={order.buyer.is_verified_student} compact />
                </span>
              </span>
              {isBuyer ? <Badge tone="ice">{t("common.you")}</Badge> : null}
            </div>
            <h2 className="mt-2">{t("common.seller")}</h2>
            {order.seller ? (
              <div className="history-item">
                <span className="account-quick__icon" aria-hidden="true">
                  {order.seller.display_name.slice(0, 2).toUpperCase()}
                </span>
                <span className="history-item__body">
                  <span className="history-item__title">{order.seller.display_name}</span>
                  <span className="history-item__meta">
                    <StudentVerifiedBadge verified={order.seller.is_verified_student} compact />
                  </span>
                </span>
                {isSeller ? <Badge tone="ice">{t("common.you")}</Badge> : null}
              </div>
            ) : (
              <div className="history-item">
                <span className="account-quick__icon" aria-hidden="true">
                  <IconBook size={16} />
                </span>
                <span className="history-item__body">
                  <span className="history-item__title">CampusBook</span>
                  <span className="history-item__meta">{t("orders.campusBookSeller")}</span>
                </span>
                <Badge tone="emerald">{t("orders.official")}</Badge>
              </div>
            )}
            {isBuyer || isSeller ? (
              <div className="info-list mt-2">
                <div className="info-list__row">
                  <dt>{isBuyer ? t("orders.contactSeller") : t("orders.contactBuyer")}</dt>
                  <dd dir="ltr">
                    {counterpartPhone ? (
                      <a className="phone-link" href={`tel:${counterpartPhone}`}>
                        {counterpartPhone}
                      </a>
                    ) : (
                      t("common.notAvailable")
                    )}
                  </dd>
                </div>
              </div>
            ) : null}
            {counterpartPhone ? null : (
              <InlineNotice tone="info" className="mt-2" icon={<IconShield size={18} />}>
                {contactNotice}
              </InlineNotice>
            )}
          </section>

          <section className="account-card">
            <h2>{t("orders.timeline")}</h2>
            <p className="small muted">
              {t("orders.created")}: {formatDate(order.created_at)}
              <br />
              {t("common.date")}: {formatDate(order.updated_at)}
            </p>
          </section>
        </aside>
      </div>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={t("orders.cancelTitle")}
        description={
          order.status === "AWAITING_PAYMENT"
            ? t("orders.cancelImmediate")
            : t("orders.cancelReview")
        }
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCancelOpen(false)}>
              {t("common.close")}
            </Button>
            <Button
              variant="danger"
              loading={cancelBusy}
              onClick={() => void submitCancellation()}
            >
              {t("orders.cancel")}
            </Button>
          </>
        }
      >
        <TextArea
          label={t("orders.cancelReason")}
          value={cancelReason}
          onChange={(event) => setCancelReason(event.target.value)}
          required
        />
        {cancelError ? (
          <InlineNotice tone="danger" className="mt-2">
            {cancelError}
          </InlineNotice>
        ) : null}
      </Modal>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t("orders.confirmTitle")}
        description={t("orders.confirmNote")}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="emerald"
              loading={confirmBusy}
              onClick={() => void submitConfirmation()}
            >
              {t("orders.confirmDelivery")}
            </Button>
          </>
        }
      >
        <TextArea
          label={t("orders.cancelReason")}
          hint={t("common.optional")}
          value={confirmNote}
          onChange={(event) => setConfirmNote(event.target.value)}
        />
        {confirmError ? (
          <InlineNotice tone="danger" className="mt-2">
            {confirmError}
          </InlineNotice>
        ) : null}
      </Modal>
    </div>
  );
}

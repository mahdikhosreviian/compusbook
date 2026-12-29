import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { listingsApi, ordersApi } from "../api/endpoints";
import type { Listing, Order } from "../api/types";
import { useApiResource } from "../hooks/useApiResource";
import { usePageMeta } from "../hooks/useUtilities";
import { useI18n } from "../i18n/I18nContext";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useToast } from "../context/ToastContext";
import { BookCover } from "../components/catalog/BookCover";
import { Badge, PriceDisplay } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { CheckboxField } from "../components/ui/Field";
import { EmptyState, InlineNotice, PageLoader } from "../components/ui/States";
import { errorText } from "../lib/errors";
import {
  IconAlert,
  IconArrowLeft,
  IconCheck,
  IconPackage,
  IconShield,
  IconWallet,
} from "../components/Icons";

type Failure = { title: string; message: string };

export default function CheckoutPage() {
  const { t, formatDate, formatNumber, formatToman } = useI18n();
  const { user, isAuthenticated } = useAuth();
  const cart = useCart();
  const { showToast } = useToast();
  usePageMeta(t("checkout.title"), t("checkout.subtitle"));

  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [failures, setFailures] = useState<Failure[]>([]);
  const [created, setCreated] = useState<Order[]>([]);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [paymentErrors, setPaymentErrors] = useState<Record<string, string>>({});

  const key = cart.items.map((item) => `${item.listingId}:${item.priceRial}`).join("|");
  const validation = useApiResource<Record<number, Listing | null>>(
    async () => {
      const entries = await Promise.all(
        cart.items.map(async (item) => {
          try {
            const listing = await listingsApi.detail(item.listingId);
            return [item.listingId, listing] as const;
          } catch {
            return [item.listingId, null] as const;
          }
        }),
      );
      return Object.fromEntries(entries);
    },
    [key],
    cart.items.length > 0 && isAuthenticated,
  );

  const readyItems = useMemo(
    () =>
      cart.items.filter((item) => {
        const live = validation.data?.[item.listingId];
        return live && live.status === "ACTIVE";
      }),
    [cart.items, validation.data],
  );

  const total = readyItems.reduce((sum, item) => sum + item.priceRial, 0);

  useEffect(() => {
    if (created.length > 0 || failures.length > 0) {
      window.scrollTo(0, 0);
    }
  }, [created.length, failures.length]);

  const createOrders = async () => {
    if (!agreed) return;
    setSubmitting(true);
    setFailures([]);
    const createdOrders: Order[] = [];
    const nextFailures: Failure[] = [];
    for (const item of readyItems) {
      try {
        const order = await ordersApi.create(item.listingId);
        createdOrders.push(order);
        cart.remove(item.listingId);
      } catch (error) {
        nextFailures.push({ title: item.bookTitle, message: errorText(error, t) });
      }
    }
    setCreated(createdOrders);
    setFailures(nextFailures);
    setSubmitting(false);
    if (createdOrders.length > 0) {
      showToast({
        message: t("orders.created"),
        type: nextFailures.length > 0 ? "warning" : "success",
      });
    }
  };

  const payOrder = async (order: Order) => {
    setPayingId(order.id);
    setPaymentErrors((current) => ({ ...current, [order.id]: "" }));
    try {
      const payment = await ordersApi.initiatePayment(order.id);
      if (payment.checkout_url) {
        window.location.assign(payment.checkout_url);
        return;
      }
      setPaymentErrors((current) => ({
        ...current,
        [order.id]: t("checkout.paymentUnavailableHint"),
      }));
    } catch (error) {
      setPaymentErrors((current) => ({
        ...current,
        [order.id]: errorText(error, t),
      }));
    } finally {
      setPayingId(null);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="container page">
        <EmptyState
          title={t("checkout.authRequired")}
          text={t("checkout.authRequiredHint")}
          action={<Link className="btn btn--primary btn--sm" to="/auth?next=/checkout">{t("common.login")}</Link>}
        />
      </div>
    );
  }

  if (created.length > 0 || failures.length > 0) {
    return (
      <div className="container page">
        <div className="checkout-result">
          <span className="checkout-result__icon" aria-hidden="true">
            {created.length > 0 ? <IconCheck size={28} /> : <IconAlert size={28} />}
          </span>
          <h1>{created.length > 0 ? t("checkout.resultTitle") : t("common.error")}</h1>
          <p>{t("checkout.resultHint")}</p>

          {created.length > 0 ? (
            <div className="result-orders">
              {created.map((order) => (
                <div className="result-order" key={order.id}>
                  <span className="order-card__cover">
                    <BookCover title={order.item.title_snapshot} />
                  </span>
                  <span className="result-order__body">
                    <span className="result-order__title">{order.item.title_snapshot}</span>
                    <span className="result-order__meta">
                      {t("orders.orderNumber", { id: order.id.slice(0, 8) })} ·{" "}
                      {formatToman(order.total_amount_rial)}
                    </span>
                  </span>
                  <Link className="btn btn--secondary btn--sm" to={`/orders/${order.id}`}>
                    {t("checkout.viewOrder")}
                  </Link>
                  <Button
                    size="sm"
                    loading={payingId === order.id}
                    onClick={() => void payOrder(order)}
                  >
                    {t("orders.payNow")}
                  </Button>
                </div>
              ))}
            </div>
          ) : null}

          {failures.length > 0 ? (
            <div className="stack" style={{ marginBlock: 18, textAlign: "start" }}>
              {failures.map((failure) => (
                <InlineNotice key={failure.title} tone="danger" title={failure.title}>
                  {failure.message}
                </InlineNotice>
              ))}
            </div>
          ) : null}

          {Object.values(paymentErrors).some(Boolean) ? (
            <div className="stack" style={{ marginBlock: 18, textAlign: "start" }}>
              {Object.entries(paymentErrors)
                .filter(([, message]) => Boolean(message))
                .map(([id, message]) => (
                  <InlineNotice key={id} tone="warning" title={t("checkout.paymentUnavailable")}>
                    {message}
                  </InlineNotice>
                ))}
            </div>
          ) : null}

          <div className="row" style={{ justifyContent: "center" }}>
            <Link className="btn btn--primary" to="/orders">{t("common.orders")}</Link>
            <Link className="btn btn--secondary" to="/search">{t("cart.continue")}</Link>
          </div>
        </div>
      </div>
    );
  }

  if (cart.items.length === 0) {
    return (
      <div className="container page">
        <EmptyState
          title={t("checkout.emptyCart")}
          text={t("cart.emptyHint")}
          action={<Link className="btn btn--primary btn--sm" to="/search">{t("cart.browse")}</Link>}
        />
      </div>
    );
  }

  if (validation.loading) {
    return <div className="container page"><PageLoader /></div>;
  }

  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__copy">
          <span className="eyebrow">{t("checkout.title")}</span>
          <h1>{t("checkout.title")}</h1>
          <p>{t("checkout.subtitle")}</p>
        </div>
        <Link className="btn btn--ghost btn--sm" to="/cart">
          <IconArrowLeft size={15} /> {t("checkout.backToCart")}
        </Link>
      </div>

      <div className="checkout-steps">
        <div className="checkout-step is-done">
          <span className="checkout-step__num">{formatNumber(1)}</span>
          <span>{t("cart.title")}</span>
        </div>
        <div className="checkout-step is-active">
          <span className="checkout-step__num">{formatNumber(2)}</span>
          <span>{t("checkout.review")}</span>
        </div>
        <div className="checkout-step">
          <span className="checkout-step__num">{formatNumber(3)}</span>
          <span>{t("orders.payment")}</span>
        </div>
      </div>

      <div className="checkout-layout">
        <div>
          <section className="checkout-card">
            <h2>{t("checkout.contact")}</h2>
            <div className="info-list">
              <div className="info-list__row">
                <dt>{t("checkout.name")}</dt>
                <dd>{user?.full_name || t("common.notAvailable")}</dd>
              </div>
              <div className="info-list__row">
                <dt>{t("checkout.phone")}</dt>
                <dd dir="ltr">{user?.phone}</dd>
              </div>
              <div className="info-list__row">
                <dt>{t("checkout.delivery")}</dt>
                <dd>{t("checkout.inPerson")}</dd>
              </div>
            </div>
            <InlineNotice tone="info" className="mt-2">{t("checkout.inPersonNote")}</InlineNotice>
          </section>

          <section className="checkout-card">
            <h2>{t("checkout.review")}</h2>
            <div className="cart-lines">
              {cart.items.map((item) => {
                const live = validation.data?.[item.listingId];
                const available = Boolean(live && live.status === "ACTIVE");
                const priceChanged = Boolean(live && live.price_rial !== item.priceRial);
                return (
                  <div className="cart-line" key={item.listingId}>
                    <span className="cart-line__cover">
                      {item.image ? (
                        <img src={item.image} alt={item.bookTitle} />
                      ) : (
                        <BookCover title={item.bookTitle} author={item.author} />
                      )}
                    </span>
                    <div className="cart-line__body">
                      <h3 className="cart-line__title">{item.bookTitle}</h3>
                      <span className="cart-line__meta">{item.sellerName}</span>
                      {!available ? (
                        <Badge tone="danger">{t("cart.itemUnavailable")}</Badge>
                      ) : priceChanged ? (
                        <Badge tone="warning">{t("cart.priceChanged")}</Badge>
                      ) : (
                        <Badge tone="emerald" dot>{t("availability.available")}</Badge>
                      )}
                    </div>
                    <div className="cart-line__side">
                      <PriceDisplay rial={live?.price_rial ?? item.priceRial} size="md" />
                      {priceChanged && live ? (
                        <span className="small muted">
                          {formatToman(item.priceRial)} → {formatToman(live.price_rial)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="small muted mt-2">{t("checkout.stockValidated")}</p>
          </section>

          <section className="checkout-card">
            <h2>{t("checkout.delivery")}</h2>
            <InlineNotice tone="success" title={t("checkout.inPerson")}>
              {t("checkout.inPersonNote")}
            </InlineNotice>
            <p className="small muted mt-2">{t("checkout.delivery")}: {t("orders.deliveryInPerson")}</p>
          </section>

          <section className="checkout-card">
            <CheckboxField
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
              label={t("checkout.agree")}
            />
            {!cart.items.some((item) => validation.data?.[item.listingId]) ? (
              <InlineNotice tone="danger" className="mt-2">{t("checkout.partialError")}</InlineNotice>
            ) : null}
            <div className="form-actions">
              <Link className="btn btn--ghost btn--sm" to="/cart">{t("checkout.backToCart")}</Link>
              <Button
                size="lg"
                loading={submitting}
                disabled={!agreed || readyItems.length === 0}
                onClick={() => void createOrders()}
                iconStart={<IconPackage size={17} />}
              >
                {t("checkout.createOrders")}
              </Button>
            </div>
          </section>

          <InlineNotice tone="info" icon={<IconShield size={18} />}>
            {t("checkout.paymentUnavailableHint")}
          </InlineNotice>
        </div>

        <aside className="summary-card">
          <h2>{t("cart.summary")}</h2>
          <div className="summary-row">
            <span>{t("checkout.review")}</span>
            <strong>{readyItems.length}</strong>
          </div>
          <div className="summary-row">
            <span>{t("cart.itemPrice")}</span>
            <strong>{formatToman(total)}</strong>
          </div>
          <div className="summary-row summary-row--total">
            <span>{t("cart.subtotal")}</span>
            <PriceDisplay rial={total} size="md" />
          </div>
          <p className="summary-note">{t("cart.feesNote")}</p>
          <p className="summary-note">
            <IconWallet size={13} /> {t("checkout.noPayment")}
          </p>
          <p className="summary-note">
            {t("checkout.delivery")}: {t("checkout.inPerson")}
          </p>
          <p className="summary-note">
            {t("checkout.created")} · {formatDate(new Date())}
          </p>
          <Button
            size="lg"
            fullWidth
            loading={submitting}
            disabled={!agreed || readyItems.length === 0}
            onClick={() => void createOrders()}
          >
            {t("checkout.createOrders")}
          </Button>
        </aside>
      </div>
    </div>
  );
}

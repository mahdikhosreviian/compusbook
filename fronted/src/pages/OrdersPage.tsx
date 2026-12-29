import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ordersApi } from "../api/endpoints";
import type { Order } from "../api/types";
import { useApiResource } from "../hooks/useApiResource";
import { usePageMeta } from "../hooks/useUtilities";
import { useI18n } from "../i18n/I18nContext";
import { useAuth } from "../context/AuthContext";
import { BookCover } from "../components/catalog/BookCover";
import { Badge, PriceDisplay } from "../components/ui/Badge";
import { Pagination } from "../components/ui/Pagination";
import { EmptyState, ErrorState, PageLoader } from "../components/ui/States";
import {
  orderStatusKey,
  orderStatusTone,
  paymentStatusKey,
  paymentStatusTone,
} from "../lib/orderStatus";
import { IconPackage } from "../components/Icons";

type Filter = "all" | "buying" | "selling";

const PAGE_SIZE = 50;

export default function OrdersPage() {
  const { t, formatDate } = useI18n();
  const { user } = useAuth();
  usePageMeta(t("orders.title"), t("orders.subtitle"));

  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);

  const resource = useApiResource(
    () => ordersApi.list({ page, page_size: PAGE_SIZE }),
    [page],
    Boolean(user),
  );

  useEffect(() => {
    setPage(1);
  }, [filter]);

  const orders = useMemo(() => {
    const source = resource.data?.results ?? [];
    if (!user) return source;
    if (filter === "buying") return source.filter((order) => order.buyer.id === user.id);
    if (filter === "selling") {
      return source.filter((order) => order.seller?.id === user.id);
    }
    return source;
  }, [resource.data, filter, user]);

  const roleLabel = (order: Order) => {
    if (user && order.buyer.id === user.id) return t("common.buyer");
    if (user && order.seller?.id === user.id) return t("common.seller");
    return t("common.role");
  };

  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__copy">
          <span className="eyebrow">{t("common.orders")}</span>
          <h1>{t("orders.title")}</h1>
          <p>{t("orders.subtitle")}</p>
        </div>
        <div className="page-head__actions">
          <Link className="btn btn--secondary btn--sm" to="/requests">
            {t("requests.title")}
          </Link>
          <Link className="btn btn--primary btn--sm" to="/sell">
            {t("common.sell")}
          </Link>
        </div>
      </div>

      <div className="orders-tabs" role="tablist" aria-label={t("orders.title")}>
        {(
          [
            ["all", "orders.filterAll"],
            ["buying", "orders.filterBuying"],
            ["selling", "orders.filterSelling"],
          ] as Array<[Filter, string]>
        ).map(([value, key]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={filter === value}
            className={filter === value ? "is-active" : undefined}
            onClick={() => setFilter(value)}
          >
            {t(key)}
          </button>
        ))}
      </div>

      {resource.loading && !resource.data ? <PageLoader /> : null}

      {resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : null}

      {!resource.loading && !resource.error && orders.length === 0 ? (
        <EmptyState
          title={filter === "all" ? t("orders.empty") : t("orders.empty")}
          text={t("orders.emptyHint")}
          icon={<IconPackage size={28} />}
          action={
            <Link className="btn btn--primary btn--sm" to="/search">
              {t("cart.browse")}
            </Link>
          }
        />
      ) : null}

      {orders.length > 0 ? (
        <>
          <div className="orders-list">
            {orders.map((order) => (
              <article className="order-card" key={order.id}>
                <div className="order-card__head">
                  <span className="order-card__id">
                    {t("orders.orderNumber", { id: order.id.slice(0, 8) })}
                  </span>
                  <Badge tone={orderStatusTone(order.status)} dot>
                    {t(orderStatusKey(order.status))}
                  </Badge>
                  {order.payment_status ? (
                    <Badge tone={paymentStatusTone(order.payment_status)}>
                      {t(paymentStatusKey(order.payment_status))}
                    </Badge>
                  ) : null}
                  <span className="order-card__role">{roleLabel(order)}</span>
                </div>
                <div className="order-card__body">
                  <span className="order-card__cover" aria-hidden="true">
                    <BookCover
                      title={order.item.title_snapshot || t("orders.unknownItem")}
                    />
                  </span>
                  <div>
                    <h2 className="order-card__title">
                      {order.item.title_snapshot || t("orders.unknownItem")}
                    </h2>
                    <p className="order-card__meta">
                      {order.kind === "C2C" ? t("orders.kindC2C") : t("orders.kindSupplied")}
                      {" · "}
                      {formatDate(order.created_at)}
                      {order.item.quantity > 1 ? ` · ×${order.item.quantity}` : ""}
                    </p>
                  </div>
                  <div className="order-card__side">
                    <PriceDisplay rial={order.total_amount_rial} size="md" />
                  </div>
                </div>
                <div className="order-card__foot">
                  <span className="small muted">
                    {order.delivery_method === "IN_PERSON"
                      ? t("orders.deliveryInPerson")
                      : order.delivery_method}
                  </span>
                  <Link
                    className="btn btn--secondary btn--sm"
                    to={`/orders/${order.id}`}
                  >
                    {t("orders.track")}
                  </Link>
                </div>
              </article>
            ))}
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

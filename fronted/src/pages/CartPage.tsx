import { useMemo } from "react";
import { Link } from "react-router-dom";
import { listingsApi } from "../api/endpoints";
import type { Listing } from "../api/types";
import { useApiResource } from "../hooks/useApiResource";
import { usePageMeta } from "../hooks/useUtilities";
import { useI18n } from "../i18n/I18nContext";
import { useCart } from "../context/CartContext";
import { BookCover } from "../components/catalog/BookCover";
import { Badge, PriceDisplay } from "../components/ui/Badge";
import { EmptyState, InlineNotice, Skeleton } from "../components/ui/States";
import { IconArrowLeft, IconCart, IconPackage, IconTrash } from "../components/Icons";

export default function CartPage() {
  const { t, formatToman, formatNumber } = useI18n();
  const cart = useCart();
  usePageMeta(t("cart.title"), t("cart.subtitle"));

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
    cart.items.length > 0,
  );

  const groups = useMemo(() => {
    const map = new Map<number, typeof cart.items>();
    for (const item of cart.items) {
      const current = map.get(item.sellerId) ?? [];
      current.push(item);
      map.set(item.sellerId, current);
    }
    return Array.from(map.entries());
  }, [cart.items]);

  const issues = cart.items.filter((item) => {
    const live = validation.data?.[item.listingId];
    if (validation.loading) return false;
    if (!live) return true;
    return live.status !== "ACTIVE" || live.price_rial !== item.priceRial;
  });

  if (cart.items.length === 0) {
    return (
      <div className="container page">
        <div className="page-head">
          <div className="page-head__copy">
            <span className="eyebrow">{t("common.cart")}</span>
            <h1>{t("cart.title")}</h1>
            <p>{t("cart.subtitle")}</p>
          </div>
        </div>
        <EmptyState
          title={t("cart.empty")}
          text={t("cart.emptyHint")}
          icon={<IconCart size={28} />}
          action={<Link className="btn btn--primary btn--sm" to="/search">{t("cart.browse")}</Link>}
        />
      </div>
    );
  }

  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__copy">
          <span className="eyebrow">{t("common.cart")}</span>
          <h1>{t("cart.title")}</h1>
          <p>{t("cart.subtitle")}</p>
        </div>
        <div className="page-head__actions">
          <Link className="btn btn--ghost btn--sm" to="/search">
            <IconArrowLeft size={15} /> {t("cart.continue")}
          </Link>
        </div>
      </div>

      <InlineNotice tone="info" className="mb-2">
        {t("cart.localNote")} · {t("cart.singleCopy")}
      </InlineNotice>

      {issues.length > 0 ? (
        <InlineNotice tone="warning" className="mb-2" title={t("cart.issuesTitle")}>
          {t("cart.issuesText")}
        </InlineNotice>
      ) : null}

      <div className="cart-layout">
        <div>
          {groups.map(([sellerId, items]) => (
            <section key={sellerId} className="mb-3">
              <div className="row row--between mb-1">
                <span className="small muted">
                  <IconPackage size={13} /> {t("cart.sellerGroup", { name: items[0].sellerName })}
                </span>
                <Badge tone="muted">{t("cart.items", { count: formatNumber(items.length) })}</Badge>
              </div>
              <div className="cart-lines">
                {items.map((item) => {
                  const live = validation.data?.[item.listingId];
                  const changed = !validation.loading && live && live.price_rial !== item.priceRial;
                  const unavailable = !validation.loading && (!live || live.status !== "ACTIVE");
                  return (
                    <article className="cart-line" key={item.listingId}>
                      <Link to={`/listings/${item.listingId}`} className="cart-line__cover">
                        {item.image ? (
                          <img src={item.image} alt={item.bookTitle} />
                        ) : (
                          <BookCover title={item.bookTitle} author={item.author} />
                        )}
                      </Link>
                      <div className="cart-line__body">
                        <h3 className="cart-line__title">
                          <Link to={`/listings/${item.listingId}`}>{item.bookTitle}</Link>
                        </h3>
                        <span className="cart-line__meta">{item.author}</span>
                        {item.editionLabel ? <span className="cart-line__meta">{item.editionLabel}</span> : null}
                        <span className="cart-line__seller">
                          {t("listing.seller")}: {item.sellerName}
                        </span>
                        {changed ? (
                          <span className="small" style={{ color: "#96650e" }}>
                            {t("cart.priceChanged")}: {formatToman(live.price_rial)}
                          </span>
                        ) : null}
                        {unavailable ? (
                          <span className="small" style={{ color: "#a3301f" }}>
                            {t("cart.itemUnavailable")}
                          </span>
                        ) : null}
                      </div>
                      <div className="cart-line__side">
                        {validation.loading ? (
                          <Skeleton width={86} height={18} />
                        ) : (
                          <PriceDisplay rial={item.priceRial} size="md" />
                        )}
                        <button
                          type="button"
                          className="cart-line__remove"
                          onClick={() => cart.remove(item.listingId)}
                        >
                          <IconTrash size={13} /> {t("cart.remove")}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        <aside className="summary-card">
          <h2>{t("cart.summary")}</h2>
          <div className="summary-row">
            <span>{t("cart.itemsLabel")}</span>
            <strong>{formatNumber(cart.count)}</strong>
          </div>
          <div className="summary-row">
            <span>{t("cart.itemPrice")}</span>
            <strong>{formatToman(cart.subtotalRial)}</strong>
          </div>
          <div className="summary-row summary-row--total">
            <span>{t("cart.subtotal")}</span>
            <PriceDisplay rial={cart.subtotalRial} size="md" />
          </div>
          <p className="summary-note">{t("cart.feesNote")}</p>
          <Link className="btn btn--primary btn--lg btn--block" to="/checkout">
            {t("cart.checkout")}
          </Link>
          <Link className="btn btn--ghost btn--sm btn--block" to="/search">
            {t("cart.continue")}
          </Link>
          <p className="summary-note">
            {t("checkout.inPerson")} · {t("cart.localNote")}
          </p>
        </aside>
      </div>
    </div>
  );
}

import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Info,
  LockKeyhole,
  Package,
  ReceiptText,
  ShieldCheck,
  ShoppingBag,
  Store,
  Trash2,
  TriangleAlert,
  Truck,
  UserRoundCheck,
  Wallet,
} from "lucide-react";
import { ApiError } from "../api/client";
import { ordersApi } from "../api/endpoints";
import type { Order, Payment } from "../api/types";
import { useAuth } from "../lib/auth";
import { useCart } from "../lib/cart";
import { useI18n } from "../lib/i18n";
import { useToast } from "../lib/toast";
import { useDocumentTitle } from "../lib/useAsync";
import {
  formatCondition,
  formatNumber,
  formatOrderStatus,
} from "../lib/format";
import {
  Badge,
  Button,
  ConditionBadge,
  DataRow,
  EmptyState,
  InlineNote,
  Money,
  OrderStatusBadge,
  PageHeader,
  SectionHeading,
} from "../components/ui";
import { CatalogCover } from "../components/cards";

export function CartPage() {
  const { t, lang, locale } = useI18n();
  const cart = useCart();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  useDocumentTitle(t("nav.cart"));

  const copy = {
    fa: {
      eyebrow: "انتخاب شما",
      title: "سبد انتخاب",
      lede: "این سبد فقط انتخاب شماست؛ رزرو و پرداخت هنگام ثبت سفارش انجام می‌شود و وضعیت نهایی را سرور تعیین می‌کند.",
      items: "نسخه‌های انتخاب‌شده",
      empty: "سبد انتخاب خالی است",
      emptyBody: "از کاتالوگ یا آگهی‌های واقعی، نسخهٔ مورد نظرتان را اضافه کنید.",
      browse: "کاوش در کاتالوگ",
      seller: "فروشنده",
      edition: "نسخه",
      remove: "برداشتن",
      clear: "خالی کردن سبد",
      summary: "جمع‌بندی",
      subtotal: "جمع قیمت آگهی‌ها",
      shipping: "تحویل",
      shippingValue: "حضوری — بدون هزینهٔ ارسال در این مرحله",
      total: "جمع تقریبی",
      checkout: "ادامه به ثبت سفارش",
      login: "برای ادامه وارد شوید",
      noteTitle: "چند نکتهٔ واقعی",
      note1: "هر آگهی یک سفارش مستقل می‌سازد؛ چند کتاب یعنی چند سفارش.",
      note2: "قیمت و موجودی هنگام ثبت سفارش دوباره در سرور بررسی می‌شود.",
      note3: "پرداخت در این نسخه fail-closed است؛ هیچ موفقیتی در رابط ساخته نمی‌شود.",
      note4: "اگر فروشندهٔ آگهی خودتان باشید، سرور سفارش را رد می‌کند.",
      limit: "حداکثر ۱۲ نسخه در سبد.",
      continueShopping: "ادامهٔ خرید",
      sellerGroup: "فروشنده",
      loginCta: "ورود و ادامه",
    },
    en: {
      eyebrow: "Your selection",
      title: "Selection",
      lede: "This is only your selection; reservation and payment happen when you place orders, and the server decides the final state.",
      items: "Selected copies",
      empty: "Your selection is empty",
      emptyBody: "Add a copy from the real catalog or listings.",
      browse: "Browse the catalog",
      seller: "Seller",
      edition: "Edition",
      remove: "Remove",
      clear: "Clear selection",
      summary: "Summary",
      subtotal: "Listing prices",
      shipping: "Handover",
      shippingValue: "In person — no shipping fee at this stage",
      total: "Estimated total",
      checkout: "Continue to checkout",
      login: "Sign in to continue",
      noteTitle: "Honest notes",
      note1: "Each listing becomes its own order; several books mean several orders.",
      note2: "Price and availability are checked again by the server when ordering.",
      note3: "Payments are fail-closed in this build; no success is invented in the UI.",
      note4: "If you are the seller of a listing, the server rejects the order.",
      limit: "Up to 12 copies in the selection.",
      continueShopping: "Keep exploring",
      sellerGroup: "Seller",
      loginCta: "Sign in and continue",
    },
  }[lang];

  const total = cart.items.reduce((sum, item) => sum + item.priceRial, 0);
  const groups = useMemo(() => {
    const map = new Map<number, { name: string; items: typeof cart.items }>();
    cart.items.forEach((item) => {
      const entry = map.get(item.sellerId) ?? { name: item.sellerName, items: [] };
      entry.items.push(item);
      map.set(item.sellerId, entry);
    });
    return [...map.values()];
  }, [cart.items]);

  const proceed = () => {
    if (!user) {
      navigate("/auth", { state: { from: "/checkout" } });
      return;
    }
    navigate("/checkout");
  };

  return (
    <div className="route-view container cart-page">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.lede}
        actions={
          cart.count > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              icon={<Trash2 size={15} />}
              onClick={() => {
                cart.clear();
                toast.push(copy.clear, "info");
              }}
            >
              {copy.clear}
            </Button>
          ) : undefined
        }
      />

      {cart.count === 0 ? (
        <EmptyState
          title={copy.empty}
          body={copy.emptyBody}
          icon={<ShoppingBag size={24} />}
          action={
            <Link to="/catalog" className="btn btn-primary btn-sm">
              {copy.browse} <ArrowUpRight size={15} />
            </Link>
          }
        />
      ) : (
        <div className="cart-layout">
          <section className="cart-items">
            <SectionHeading
              eyebrow={`${formatNumber(cart.count, locale)} / ${formatNumber(12, locale)}`}
              title={copy.items}
            />
            {groups.map((group) => (
              <div key={group.name} className="cart-group">
                <div className="cart-group-head">
                  <Store size={15} />
                  <span>{copy.sellerGroup}</span>
                  <strong>{group.name}</strong>
                </div>
                <ul>
                  {group.items.map((item) => (
                    <li key={item.listingId} className="cart-row">
                      <Link to={`/listings/${item.listingId}`} className="cart-thumb">
                        {item.image ? (
                          <img src={item.image} alt="" />
                        ) : (
                          <CatalogCover
                            title={item.title}
                            author={item.author}
                            editionLabel={item.editionLabel}
                            seed={item.editionId}
                            compact
                          />
                        )}
                      </Link>
                      <div className="cart-row-copy">
                        <Link to={`/listings/${item.listingId}`} className="cart-row-title">
                          {item.title}
                        </Link>
                        <span className="cart-row-author">{item.author}</span>
                        <div className="cart-row-meta">
                          <ConditionBadge label={formatCondition(item.condition, t)} />
                          <span>
                            {copy.edition}: {item.editionLabel}
                          </span>
                        </div>
                      </div>
                      <div className="cart-row-price">
                        <Money rial={item.priceRial} showToman />
                        <button
                          type="button"
                          className="text-link danger-link small"
                          onClick={() => cart.remove(item.listingId)}
                        >
                          <Trash2 size={13} /> {copy.remove}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>

          <aside className="cart-summary">
            <div className="summary-card">
              <span className="eyebrow">
                <ReceiptText size={14} /> {copy.summary}
              </span>
              <DataRow label={copy.subtotal}>
                <Money rial={total} showToman />
              </DataRow>
              <DataRow label={copy.shipping}>{copy.shippingValue}</DataRow>
              <div className="summary-total">
                <span>{copy.total}</span>
                <Money rial={total} showToman />
              </div>
              <Button size="lg" className="btn-block" onClick={proceed}>
                <LockKeyhole size={16} />
                {user ? copy.checkout : copy.loginCta}
              </Button>
              <small className="summary-limit">{copy.limit}</small>
            </div>

            <div className="summary-notes">
              <h3>
                <Info size={15} /> {copy.noteTitle}
              </h3>
              <ul>
                <li><Package size={13} /> {copy.note1}</li>
                <li><ShieldCheck size={13} /> {copy.note2}</li>
                <li><CreditCard size={13} /> {copy.note3}</li>
                <li><UserRoundCheck size={13} /> {copy.note4}</li>
              </ul>
              <Link to="/catalog" className="text-link">
                {copy.continueShopping} <ArrowUpRight size={14} />
              </Link>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

type CheckoutResult = {
  itemId: number;
  title: string;
  seller: string;
  priceRial: number;
  order: Order | null;
  error: string | null;
  payment: Payment | null;
  paymentError: string | null;
  paying: boolean;
};

export function CheckoutPage() {
  const { t, lang, locale } = useI18n();
  const cart = useCart();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<CheckoutResult[] | null>(null);

  useDocumentTitle(lang === "fa" ? "ثبت سفارش" : "Checkout");

  const copy = {
    fa: {
      eyebrow: "مسیر سفارش",
      title: "ثبت سفارش",
      lede: "سفارش‌ها یکی‌یکی برای هر آگهی ثبت می‌شوند. سپس می‌توانید برای هر سفارش پرداخت را آغاز کنید؛ تأیید پرداخت فقط با سرور است.",
      steps: ["بازبینی", "ثبت سفارش‌ها", "پرداخت"],
      review: "بازبینی انتخاب",
      seller: "فروشنده",
      condition: "وضعیت",
      edition: "نسخه",
      delivery: "تحویل حضوری",
      deliveryBody: "پس از تأیید پرداخت، شمارهٔ تماس طرفین توسط سرور در دسترس قرار می‌گیرد.",
      contactTitle: "تماس و هماهنگی",
      contactBody: "شمارهٔ تماس شما فقط پس از پرداخت تأییدشده برای فروشنده قابل مشاهده است. هیچ شماره‌ای از سمت رابط ساخته نمی‌شود.",
      total: "جمع سفارش‌ها",
      count: "سفارش",
      place: "ثبت سفارش‌ها",
      placing: "در حال ثبت…",
      empty: "سبد خالی است",
      emptyBody: "برای ثبت سفارش ابتدا نسخه‌ای انتخاب کنید.",
      browse: "کاوش در کاتالوگ",
      done: "نتیجهٔ ثبت",
      doneLede: "هر ردیف یک سفارش مستقل است. وضعیت پرداخت را از همان ردیف یا صفحهٔ سفارش پیگیری کنید.",
      orderCreated: "سفارش ثبت شد",
      orderFailed: "سفارش ثبت نشد",
      openOrder: "بازکردن سفارش",
      pay: "شروع پرداخت",
      paying: "در حال آغاز…",
      paidNote: "وضعیت پرداخت پس از بازگشت از درگاه یا وبهوک سرور به‌روزرسانی می‌شود.",
      provider: "درگاه",
      checkoutUrl: "لینک پرداخت",
      openGateway: "رفتن به درگاه",
      payFailed: "آغاز پرداخت ناموفق بود",
      payDisabled: "درگاه پرداخت ممکن است در این محیط غیرفعال باشد؛ سفارش شما باقی می‌ماند.",
      paymentCaution: "هرگز پرداخت موفق را از این صفحه فرض نکنید. تا زمانی که سرور وضعیت را تأیید نکند، سفارش در انتظار پرداخت است.",
      backCart: "بازگشت به سبد",
      goOrders: "همهٔ سفارش‌ها",
      reviewNote: "قیمت نهایی، موجودی و مجاز بودن خرید در سرور دوباره بررسی می‌شود.",
      clearHint: "پس از ثبت موفق، این اقلام از سبد حذف می‌شوند.",
    },
    en: {
      eyebrow: "Order journey",
      title: "Checkout",
      lede: "One order is created per listing. You can then initiate payment per order; payment confirmation comes from the server only.",
      steps: ["Review", "Create orders", "Payment"],
      review: "Review selection",
      seller: "Seller",
      condition: "Condition",
      edition: "Edition",
      delivery: "In-person handover",
      deliveryBody: "After payment is verified, the server exposes the parties' contact numbers.",
      contactTitle: "Contact and handover",
      contactBody: "Your phone number is only visible to the seller after a verified payment. The interface never invents a number.",
      total: "Orders total",
      count: "orders",
      place: "Create orders",
      placing: "Creating…",
      empty: "Your selection is empty",
      emptyBody: "Choose a copy before checking out.",
      browse: "Browse the catalog",
      done: "Creation result",
      doneLede: "Each row is a separate order. Follow payment status from that row or the order page.",
      orderCreated: "Order created",
      orderFailed: "Order failed",
      openOrder: "Open order",
      pay: "Initiate payment",
      paying: "Starting…",
      paidNote: "Payment status updates after the gateway returns or the server webhook processes it.",
      provider: "Provider",
      checkoutUrl: "Payment link",
      openGateway: "Open gateway",
      payFailed: "Payment initiation failed",
      payDisabled: "The payment gateway may be disabled in this environment; your order remains.",
      paymentCaution: "Never assume a successful payment from this page. Until the server confirms it, the order awaits payment.",
      backCart: "Back to selection",
      goOrders: "All orders",
      reviewNote: "The final price, availability and purchase eligibility are re-checked by the server.",
      clearHint: "Successfully ordered items are removed from the selection.",
    },
  }[lang];

  const total = cart.items.reduce((sum, item) => sum + item.priceRial, 0);
  const successfulCount = results?.filter((result) => result.order).length ?? 0;

  const placeOrders = async () => {
    setBusy(true);
    const created: CheckoutResult[] = [];
    for (const item of cart.items) {
      try {
        const order = await ordersApi.create(item.listingId);
        created.push({
          itemId: item.listingId,
          title: item.title,
          seller: item.sellerName,
          priceRial: item.priceRial,
          order,
          error: null,
          payment: null,
          paymentError: null,
          paying: false,
        });
      } catch (caught) {
        created.push({
          itemId: item.listingId,
          title: item.title,
          seller: item.sellerName,
          priceRial: item.priceRial,
          order: null,
          error: caught instanceof ApiError ? caught.message : t("state.errorBody"),
          payment: null,
          paymentError: null,
          paying: false,
        });
      }
    }
    setResults(created);
    setBusy(false);
    const successfulIds = created.filter((entry) => entry.order).map((entry) => entry.itemId);
    successfulIds.forEach((id) => cart.remove(id));
    if (created.some((entry) => entry.order)) {
      toast.push(
        lang === "fa"
          ? `${created.filter((entry) => entry.order).length} سفارش ثبت شد`
          : `${created.filter((entry) => entry.order).length} orders created`,
        "success",
      );
    }
  };

  const initiatePayment = async (itemId: number) => {
    if (!results) return;
    const target = results.find((entry) => entry.itemId === itemId);
    if (!target?.order) return;
    setResults((current) =>
      current?.map((entry) => (entry.itemId === itemId ? { ...entry, paying: true } : entry)) ?? null,
    );
    try {
      const payment = await ordersApi.initiatePayment(target.order.id);
      setResults((current) =>
        current?.map((entry) =>
          entry.itemId === itemId
            ? { ...entry, payment, paymentError: null, paying: false }
            : entry,
        ) ?? null,
      );
    } catch (caught) {
      setResults((current) =>
        current?.map((entry) =>
          entry.itemId === itemId
            ? {
                ...entry,
                paymentError: caught instanceof ApiError ? caught.message : t("state.errorBody"),
                paying: false,
              }
            : entry,
        ) ?? null,
      );
    }
  };

  if (cart.count === 0 && !results) {
    return (
      <div className="route-view container checkout-page">
        <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />
        <EmptyState
          title={copy.empty}
          body={copy.emptyBody}
          icon={<ShoppingBag size={24} />}
          action={
            <Link to="/catalog" className="btn btn-primary btn-sm">
              {copy.browse} <ArrowUpRight size={15} />
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="route-view container checkout-page">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />

      <ol className="steps checkout-steps">
        <li className={`step ${results ? "done" : "current"}`}>
          <span className="step-num">1</span>
          <span>{copy.steps[0]}</span>
        </li>
        <li className={`step ${results ? "done" : ""}`}>
          <span className="step-num">2</span>
          <span>{copy.steps[1]}</span>
        </li>
        <li className={`step ${results ? "current" : ""}`}>
          <span className="step-num">3</span>
          <span>{copy.steps[2]}</span>
        </li>
      </ol>

      {!results ? (
        <div className="checkout-layout">
          <section className="checkout-review">
            <SectionHeading title={copy.review} />
            <ul className="checkout-list">
              {cart.items.map((item) => (
                <li key={item.listingId} className="checkout-row">
                  <div className="checkout-thumb">
                    {item.image ? (
                      <img src={item.image} alt="" />
                    ) : (
                      <CatalogCover
                        title={item.title}
                        author={item.author}
                        editionLabel={item.editionLabel}
                        seed={item.editionId}
                        compact
                      />
                    )}
                  </div>
                  <div className="checkout-copy">
                    <strong>{item.title}</strong>
                    <span>{item.author}</span>
                    <div className="checkout-meta">
                      <ConditionBadge label={formatCondition(item.condition, t)} />
                      <span>{copy.edition} {item.editionLabel}</span>
                      <span>{copy.seller}: {item.sellerName}</span>
                    </div>
                  </div>
                  <Money rial={item.priceRial} showToman />
                </li>
              ))}
            </ul>
            <InlineNote tone="info">{copy.reviewNote}</InlineNote>
          </section>

          <aside className="checkout-side">
            <div className="summary-card">
              <span className="eyebrow">
                <Truck size={14} /> {copy.delivery}
              </span>
              <p>{copy.deliveryBody}</p>
              <DataRow label={copy.count}>{formatNumber(cart.count, locale)}</DataRow>
              <div className="summary-total">
                <span>{copy.total}</span>
                <Money rial={total} showToman />
              </div>
              <Button
                size="lg"
                className="btn-block"
                loading={busy}
                onClick={() => void placeOrders()}
                disabled={!user}
              >
                {busy ? copy.placing : copy.place}
              </Button>
              <Link to="/cart" className="btn btn-ghost btn-sm btn-block">
                <ArrowLeft size={14} /> {copy.backCart}
              </Link>
            </div>

            <div className="summary-notes">
              <h3>
                <ShieldCheck size={15} /> {copy.contactTitle}
              </h3>
              <p>{copy.contactBody}</p>
              <InlineNote tone="warn">{copy.paymentCaution}</InlineNote>
            </div>
          </aside>
        </div>
      ) : (
        <div className="checkout-results">
          <SectionHeading
            title={copy.done}
            description={copy.doneLede}
            action={
              <Link to="/account/orders" className="btn btn-ghost btn-sm">
                {copy.goOrders} <ArrowUpRight size={14} />
              </Link>
            }
          />
          <ul className="checkout-result-list">
            {results.map((entry) => (
              <li
                key={entry.itemId}
                className={`checkout-result ${entry.order ? "ok" : "failed"}`}
              >
                <span className="checkout-result-icon">
                  {entry.order ? <CheckCircle2 size={20} /> : <TriangleAlert size={20} />}
                </span>
                <div className="checkout-result-copy">
                  <strong>{entry.title}</strong>
                  <span>
                    {entry.order ? copy.orderCreated : copy.orderFailed} · {entry.seller}
                  </span>
                  {entry.order && (
                    <div className="checkout-result-meta">
                      <Badge tone="neutral">
                        {formatNumber(entry.priceRial, locale)} {t("common.rial")}
                      </Badge>
                      <OrderStatusBadge
                        status={entry.order.status}
                        label={formatOrderStatus(entry.order.status, t)}
                      />
                      <span className="mono small">{entry.order.id.slice(0, 8)}…</span>
                    </div>
                  )}
                  {entry.error && <p className="danger-text">{entry.error}</p>}
                  {entry.payment && (
                    <div className="payment-launch">
                      <Badge tone="info">
                        <Wallet size={12} /> {copy.provider}: {entry.payment.provider || t("state.none")}
                      </Badge>
                      {entry.payment.checkout_url ? (
                        <a
                          href={entry.payment.checkout_url}
                          className="btn btn-secondary btn-sm"
                          target="_blank"
                          rel="noreferrer"
                        >
                          {copy.openGateway} <ArrowUpRight size={14} />
                        </a>
                      ) : (
                        <span className="small muted">{copy.paidNote}</span>
                      )}
                    </div>
                  )}
                  {entry.paymentError && (
                    <InlineNote tone="warn" title={copy.payFailed}>
                      {entry.paymentError}
                      <div className="small">{copy.payDisabled}</div>
                    </InlineNote>
                  )}
                </div>
                <div className="checkout-result-actions">
                  {entry.order && (
                    <>
                      <Link
                        to={`/account/orders/${entry.order.id}`}
                        className="btn btn-secondary btn-sm"
                      >
                        {copy.openOrder}
                      </Link>
                      {!entry.payment && entry.order.status === "AWAITING_PAYMENT" && (
                        <Button
                          size="sm"
                          variant="primary"
                          loading={entry.paying}
                          onClick={() => void initiatePayment(entry.itemId)}
                          icon={<CreditCard size={14} />}
                        >
                          {entry.paying ? copy.paying : copy.pay}
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {successfulCount === 0 && (
            <InlineNote tone="danger">
              {lang === "fa"
                ? "هیچ سفارشی ثبت نشد. علت هر ردیف را بررسی کنید؛ ممکن است نسخه رزرو شده یا فروشندهٔ آن خودتان باشید."
                : "No order was created. Review each row; the copy may be reserved or you may be its seller."}
            </InlineNote>
          )}
          {successfulCount > 0 && cart.count > 0 && (
            <InlineNote tone="info">{copy.clearHint}</InlineNote>
          )}
          <div className="checkout-result-foot">
            <Link to="/cart" className="btn btn-ghost btn-sm">
              <ArrowLeft size={14} /> {copy.backCart}
            </Link>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate("/account/orders")}
              icon={<Package size={15} />}
            >
              {copy.goOrders}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

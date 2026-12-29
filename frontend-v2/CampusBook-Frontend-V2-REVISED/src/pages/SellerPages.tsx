import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useNavigate, useParams } from "react-router-dom";
import {
  ArrowUpRight,
  BadgeCheck,
  Banknote,
  BookOpenCheck,
  Camera,
  CheckCircle2,
  CreditCard,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  LockKeyhole,
  Package,
  PencilLine,
  Plus,
  ReceiptText,
  ShieldCheck,
  ShieldQuestion,
  Store,
  Trash2,
  Truck,
  Upload,
  Wallet,
} from "lucide-react";
import { ApiError } from "../api/client";
import { catalogApi, listingsApi, ordersApi, sellerApi } from "../api/endpoints";
import type {
  BankAccount,
  BookEdition,
  Listing,
  ListingCondition,
  SellerPayout,
} from "../api/types";
import { useAuth } from "../lib/auth";
import { useI18n } from "../lib/i18n";
import { useToast } from "../lib/toast";
import { useAsync, useDebounced, useDocumentTitle } from "../lib/useAsync";
import {
  formatCondition,
  formatDateTime,
  formatListingStatus,
  formatMoney,
  formatNumber,
  formatOrderStatus,
  formatPaymentStatus,
} from "../lib/format";
import {
  Badge,
  Button,
  ConditionBadge,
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
  SelectField,
  Stat,
  TextAreaField,
  TextField,
  fieldError,
} from "../components/ui";

const CONDITIONS: ListingCondition[] = ["NEW", "LIKE_NEW", "GOOD", "FAIR", "POOR"];

function ownListings(listings: Listing[], userId: number | undefined): Listing[] {
  if (!userId) return [];
  return listings.filter((listing) => listing.seller.id === userId);
}

function SellerNav({ active }: { active: string }) {
  const { t, lang } = useI18n();
  const items = [
    {
      id: "dashboard",
      to: "/seller",
      label: lang === "fa" ? "میز فروشنده" : "Seller desk",
      icon: <LayoutDashboard size={16} />,
    },
    {
      id: "listings",
      to: "/seller/listings",
      label: lang === "fa" ? "آگهی‌های من" : "My listings",
      icon: <Layers size={16} />,
    },
    {
      id: "orders",
      to: "/seller/orders",
      label: lang === "fa" ? "سفارش‌های ورودی" : "Incoming orders",
      icon: <Package size={16} />,
    },
    {
      id: "payouts",
      to: "/seller/payouts",
      label: lang === "fa" ? "تسویه و حساب بانکی" : "Payouts & bank",
      icon: <Wallet size={16} />,
    },
  ];
  return (
    <nav className="seller-nav" aria-label={t("nav.sell")}>
      {items.map((item) => (
        <NavLink
          key={item.id}
          to={item.to}
          end={item.to === "/seller"}
          className={`seller-nav-link ${active === item.id ? "active" : ""}`}
        >
          {item.icon}
          <span>{item.label}</span>
        </NavLink>
      ))}
      <Link to="/account" className="seller-nav-link subtle">
        <ArrowUpRight size={15} />
        <span>{t("nav.account")}</span>
      </Link>
    </nav>
  );
}

function SellerShell({
  active,
  children,
  actions,
}: {
  active: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="route-view container seller-page">
      <div className="seller-shell">
        <aside className="seller-rail">
          <div className="seller-rail-head">
            <span className="seller-rail-mark">
              <Store size={18} />
            </span>
            <div>
              <strong>CampusBook</strong>
              <span>Seller workspace</span>
            </div>
          </div>
          <SellerNav active={active} />
        </aside>
        <section className="seller-main">
          {actions && <div className="seller-mobile-actions">{actions}</div>}
          {children}
        </section>
      </div>
    </div>
  );
}

export function SellerDashboardPage() {
  const { t, lang, locale } = useI18n();
  const { user } = useAuth();

  useDocumentTitle(lang === "fa" ? "میز فروشنده" : "Seller desk");

  const state = useAsync(async () => {
    const [listings, orders, payouts, banks] = await Promise.all([
      listingsApi.listMine({ page_size: 100 }),
      ordersApi.list({ page_size: 100 }),
      sellerApi.payouts({ page_size: 100 }),
      sellerApi.bankAccounts(),
    ]);
    return { listings, orders, payouts, banks };
  }, []);

  const copy = {
    fa: {
      eyebrow: "اتاق فرمان فروش",
      title: "میز فروشنده",
      lede: "آگهی‌ها، سفارش‌های ورودی و تسویه‌ها؛ همه از API واقعی و بدون آمار ساختگی.",
      newListing: "آگهی تازه",
      listings: "آگهی‌های من",
      active: "فعال",
      reserved: "رزرو",
      sold: "فروخته‌شده",
      incoming: "سفارش ورودی",
      awaiting: "در انتظار پرداخت",
      completed: "تکمیل‌شده",
      payouts: "تسویه‌ها",
      payoutsBody: "مبلغ تسویه‌های ثبت‌شده برای شما",
      bank: "حساب بانکی",
      bankReady: "حساب پیش‌فرض تأییدشده",
      bankMissing: "حساب تأییدشده ندارید",
      verificationTitle: "برای انتشار آگهی به تأیید دانشجویی نیاز دارید",
      verificationBody: "ساخت پیش‌نویس آگهی فقط با حساب دانشجویی تأییدشده ممکن است. مدرک خود را در صفحهٔ تأیید بارگذاری کنید.",
      verificationCta: "رفتن به تأیید",
      verified: "حساب دانشجویی تأییدشده",
      verifiedBody: "می‌توانید آگهی بسازید و منتشر کنید.",
      recent: "آخرین آگهی‌ها",
      recentOrders: "آخرین سفارش‌های فروش",
      all: "همه",
      open: "باز کردن",
      empty: "هنوز آگهی‌ای نساخته‌اید",
      emptyBody: "اولین کتاب خود را با نسخهٔ واقعی کاتالوگ ثبت کنید.",
      ordersEmpty: "سفارش فروشی ندارید",
      ordersEmptyBody: "وقتی خریداری سفارش دهد، اینجا با وضعیت واقعی ظاهر می‌شود.",
      sellerNote: "در API فعلی فروشنده اقدام «پذیرش» جدا ندارد؛ سفارش C2C پس از پرداخت تأییدشده آماده تحویل می‌شود.",
      payoutsNote: "پردازش تسویه فقط توسط مدیریت انجام می‌شود. شما وضعیت و مبلغ را می‌بینید.",
      profile: "پروفایل فروشنده",
      profileBody: "نام نمایشی و نشان تأیید از حساب شما می‌آید.",
      quick: "میان‌برها",
      addBank: "افزودن حساب",
      inbox: "صندوق سفارش",
      trend: "روند فروش",
      trendNote: "نمودار ساختگی وجود ندارد؛ شاخص‌ها از سفارش‌های واقعی محاسبه شده‌اند.",
    },
    en: {
      eyebrow: "Sales control room",
      title: "Seller desk",
      lede: "Listings, incoming orders and payouts from the live API, without invented metrics.",
      newListing: "New listing",
      listings: "My listings",
      active: "Active",
      reserved: "Reserved",
      sold: "Sold",
      incoming: "Incoming orders",
      awaiting: "Awaiting payment",
      completed: "Completed",
      payouts: "Payouts",
      payoutsBody: "Total recorded payouts for you",
      bank: "Bank account",
      bankReady: "Verified default account",
      bankMissing: "No verified account",
      verificationTitle: "Student verification is required to publish",
      verificationBody: "Creating listing drafts requires a verified student account. Upload your document on the verification page.",
      verificationCta: "Go to verification",
      verified: "Verified student account",
      verifiedBody: "You can create and publish listings.",
      recent: "Latest listings",
      recentOrders: "Latest sale orders",
      all: "All",
      open: "Open",
      empty: "No listings yet",
      emptyBody: "Create your first listing using a real catalog edition.",
      ordersEmpty: "No sale orders yet",
      ordersEmptyBody: "When a buyer orders, it appears here with the real status.",
      sellerNote: "The current API has no separate seller acceptance action; a C2C order becomes ready after payment is verified.",
      payoutsNote: "Payout processing is admin-only. You can see amounts and statuses.",
      profile: "Seller profile",
      profileBody: "Display name and verification badge come from your account.",
      quick: "Shortcuts",
      addBank: "Add account",
      inbox: "Order inbox",
      trend: "Sales pulse",
      trendNote: "There is no invented chart; figures are computed from real orders.",
    },
  }[lang];

  if (state.loading) {
    return (
      <SellerShell active="dashboard">
        <LoadingState rows={5} />
      </SellerShell>
    );
  }
  if (state.error) {
    return (
      <SellerShell active="dashboard">
        <ErrorState error={state.error} onRetry={state.reload} />
      </SellerShell>
    );
  }

  const listings = ownListings(state.data?.listings.results ?? [], user?.id);
  const saleOrders = (state.data?.orders.results ?? []).filter(
    (order) => order.seller?.id === user?.id,
  );
  const payouts = state.data?.payouts.results ?? [];
  const banks = state.data?.banks.results ?? [];
  const verifiedBank = banks.find((bank) => bank.is_default && bank.status === "VERIFIED");
  const payoutTotal = payouts
    .filter((payout) => payout.status === "PAID")
    .reduce((sum, payout) => sum + payout.amount_rial, 0);
  const activeCount = listings.filter((listing) => listing.status === "ACTIVE").length;
  const reservedCount = listings.filter((listing) => listing.status === "RESERVED").length;
  const soldCount = listings.filter((listing) => listing.status === "SOLD").length;
  const awaitingCount = saleOrders.filter(
    (order) => order.status === "AWAITING_PAYMENT",
  ).length;

  return (
    <SellerShell active="dashboard">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.lede}
        actions={
          <>
            <Link to="/seller/listings/new" className="btn btn-primary">
              <Plus size={16} /> {copy.newListing}
            </Link>
            <Link to="/seller/listings" className="btn btn-secondary">
              {copy.listings}
            </Link>
          </>
        }
      />

      {user?.profile_status === "VERIFIED" ? (
        <div className="seller-verified-strip">
          <BadgeCheck size={20} />
          <div>
            <strong>{copy.verified}</strong>
            <span>{copy.verifiedBody}</span>
          </div>
          <Badge tone="success">{`${t("verification.VERIFIED")}`}</Badge>
        </div>
      ) : (
        <div className="verification-banner warn">
          <span className="verification-banner-icon">
            <ShieldQuestion size={24} />
          </span>
          <div>
            <h2>{copy.verificationTitle}</h2>
            <p>{copy.verificationBody}</p>
          </div>
          <div className="verification-banner-actions">
            <Link to="/account/verification" className="btn btn-primary btn-sm">
              {copy.verificationCta} <ArrowUpRight size={14} />
            </Link>
          </div>
        </div>
      )}

      <div className="seller-stats">
        <Stat
          label={copy.listings}
          value={formatNumber(listings.length, locale)}
          hint={`${formatNumber(activeCount, locale)} ${copy.active}`}
          tone="default"
        />
        <Stat
          label={copy.reserved}
          value={formatNumber(reservedCount, locale)}
          hint={`${formatNumber(soldCount, locale)} ${copy.sold}`}
        />
        <Stat
          label={copy.incoming}
          value={formatNumber(saleOrders.length, locale)}
          hint={`${formatNumber(awaitingCount, locale)} ${copy.awaiting}`}
          tone={awaitingCount > 0 ? "warn" : "default"}
        />
        <Stat
          label={copy.payouts}
          value={<Money rial={payoutTotal} showToman />}
          hint={copy.payoutsBody}
          tone="accent"
        />
      </div>

      <div className="seller-dashboard-grid">
        <section className="seller-panel">
          <div className="seller-panel-head">
            <div className="info-card-head">
              <Layers size={18} />
              <h2>{copy.recent}</h2>
            </div>
            <Link to="/seller/listings" className="text-link">
              {copy.all} <ArrowUpRight size={13} />
            </Link>
          </div>
          {listings.length === 0 ? (
            <EmptyState
              compact
              title={copy.empty}
              body={copy.emptyBody}
              icon={<Store size={22} />}
              action={
                <Link to="/seller/listings/new" className="btn btn-primary btn-sm">
                  {copy.newListing}
                </Link>
              }
            />
          ) : (
            <ul className="seller-mini-list">
              {listings.slice(0, 5).map((listing) => (
                <li key={listing.id}>
                  <div className="seller-mini-thumb">
                    {listing.images[0] ? (
                      <img src={listing.images[0].image} alt="" loading="lazy" />
                    ) : (
                      <ImageIcon size={18} />
                    )}
                  </div>
                  <div className="seller-mini-copy">
                    <Link to={`/seller/listings/${listing.id}`}>{listing.book_title}</Link>
                    <span>{listing.author}</span>
                  </div>
                  <ListingStatusBadge
                    status={listing.status}
                    label={formatListingStatus(listing.status, t)}
                  />
                  <Money rial={listing.price_rial} showToman />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="seller-panel">
          <div className="seller-panel-head">
            <div className="info-card-head">
              <Package size={18} />
              <h2>{copy.recentOrders}</h2>
            </div>
            <Link to="/seller/orders" className="text-link">
              {copy.all} <ArrowUpRight size={13} />
            </Link>
          </div>
          {saleOrders.length === 0 ? (
            <EmptyState
              compact
              title={copy.ordersEmpty}
              body={copy.ordersEmptyBody}
              icon={<Package size={22} />}
            />
          ) : (
            <ul className="seller-mini-list order-mini">
              {saleOrders.slice(0, 5).map((order) => (
                <li key={order.id}>
                  <span className="seller-order-icon">
                    <Truck size={17} />
                  </span>
                  <div className="seller-mini-copy">
                    <Link to={`/account/orders/${order.id}`}>{order.item.title_snapshot}</Link>
                    <span>{order.buyer.display_name}</span>
                  </div>
                  <OrderStatusBadge
                    status={order.status}
                    label={formatOrderStatus(order.status, t)}
                  />
                  <Money rial={order.total_amount_rial} showToman />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="seller-panel seller-panel-side">
          <div className="info-card-head">
            <Wallet size={18} />
            <h2>{copy.bank}</h2>
          </div>
          {verifiedBank ? (
            <div className="bank-summary">
              <span className="bank-mark">
                <Banknote size={20} />
              </span>
              <div>
                <strong>{verifiedBank.bank_name || "—"}</strong>
                <span dir="ltr">{verifiedBank.iban_masked}</span>
              </div>
              <Badge tone="success">{verifiedBank.status_display}</Badge>
            </div>
          ) : (
            <InlineNote tone="warn">{copy.bankMissing}</InlineNote>
          )}
          <Link to="/seller/payouts" className="btn btn-secondary btn-sm btn-block">
            {copy.addBank}
          </Link>
          <InlineNote tone="info">{copy.payoutsNote}</InlineNote>
        </section>

        <section className="seller-panel seller-panel-side">
          <div className="info-card-head">
            <ShieldCheck size={18} />
            <h2>{copy.profile}</h2>
          </div>
          <p className="small muted">{copy.profileBody}</p>
          <div className="seller-profile-row">
            <span className="identity-avatar small">{user?.full_name.slice(0, 1)}</span>
            <div>
              <strong>{user?.full_name}</strong>
              <span dir="ltr">{user?.phone}</span>
            </div>
            {user?.profile_status === "VERIFIED" && (
              <BadgeCheck size={17} className="success-text" />
            )}
          </div>
          <InlineNote tone="info">{copy.sellerNote}</InlineNote>
        </section>
      </div>
    </SellerShell>
  );
}

export function SellerListingsPage() {
  const { t, lang, locale } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const [status, setStatus] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  useDocumentTitle(lang === "fa" ? "آگهی‌های من" : "My listings");

  const state = useAsync(
    () => listingsApi.listMine({ page_size: 100, status: status || undefined }),
    [status],
  );

  const copy = {
    fa: {
      eyebrow: "قفسهٔ فروش",
      title: "آگهی‌های من",
      lede: "پیش‌نویس‌ها، آگهی‌های فعال و فروخته‌شده. انتشار و خروج از دسترس از همین‌جا انجام می‌شود.",
      newListing: "آگهی تازه",
      all: "همه",
      filter: "وضعیت",
      empty: "آگهی‌ای در این وضعیت نیست",
      emptyBody: "آگهی تازه بسازید یا فیلتر را بردارید.",
      cover: "تصویر",
      book: "کتاب",
      price: "قیمت",
      condition: "وضعیت نسخه",
      created: "ساخت",
      actions: "اقدام",
      edit: "ویرایش",
      publish: "انتشار",
      unavailable: "خروج از دسترس",
      published: "آگهی منتشر شد.",
      unpublished: "آگهی از دسترس خارج شد.",
      verifiedGate: "برای انتشار نیاز به تأیید دانشجویی دارید. پیش‌نویس قابل ساخت است.",
      sellerNote: "فقط آگهی‌های خودتان اینجا نمایش داده می‌شود.",
      publicView: "نمای عمومی",
      imageCount: "تصویر",
      noImage: "بدون تصویر",
    },
    en: {
      eyebrow: "Sales shelf",
      title: "My listings",
      lede: "Drafts, active and sold listings. Publish or take offline from here.",
      newListing: "New listing",
      all: "All",
      filter: "Status",
      empty: "No listing in this state",
      emptyBody: "Create a new listing or clear the filter.",
      cover: "Cover",
      book: "Book",
      price: "Price",
      condition: "Copy condition",
      created: "Created",
      actions: "Actions",
      edit: "Edit",
      publish: "Publish",
      unavailable: "Take offline",
      published: "Listing published.",
      unpublished: "Listing taken offline.",
      verifiedGate: "Publishing requires student verification. Drafts can still be created.",
      sellerNote: "Only your own listings are shown here.",
      publicView: "Public view",
      imageCount: "images",
      noImage: "No image",
    },
  }[lang];

  const runAction = async (listing: Listing, action: "publish" | "unavailable") => {
    setBusyId(listing.id);
    try {
      if (action === "publish") {
        await listingsApi.publish(listing.id);
        toast.push(copy.published, "success");
      } else {
        await listingsApi.markUnavailable(listing.id);
        toast.push(copy.unpublished, "info");
      }
      state.reload();
    } catch (caught) {
      toast.push(
        caught instanceof ApiError ? caught.message : t("state.errorBody"),
        "error",
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SellerShell active="listings">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.lede}
        actions={
          <Link to="/seller/listings/new" className="btn btn-primary">
            <Plus size={16} /> {copy.newListing}
          </Link>
        }
      />

      {user?.profile_status !== "VERIFIED" && (
        <InlineNote tone="warn" title={copy.verifiedGate}>
          <Link to="/account/verification" className="text-link">
            {t("nav.account")} <ArrowUpRight size={13} />
          </Link>
        </InlineNote>
      )}

      <div className="seller-toolbar">
        <label className="toolbar-select">
          <span>{copy.filter}</span>
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">{copy.all}</option>
            {["DRAFT", "ACTIVE", "RESERVED", "SOLD", "UNAVAILABLE", "REMOVED"].map((value) => (
              <option key={value} value={value}>
                {formatListingStatus(value, t)}
              </option>
            ))}
          </select>
        </label>
        <span className="small muted">{copy.sellerNote}</span>
      </div>

      {state.loading ? (
        <LoadingState rows={5} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : ownListings(state.data?.results ?? [], user?.id).length === 0 ? (
        <EmptyState
          title={copy.empty}
          body={copy.emptyBody}
          icon={<Store size={24} />}
          action={
            <Link to="/seller/listings/new" className="btn btn-primary btn-sm">
              {copy.newListing}
            </Link>
          }
        />
      ) : (
        <ul className="seller-listing-list">
          {ownListings(state.data?.results ?? [], user?.id).map((listing) => (
            <li key={listing.id} className="seller-listing-row">
              <Link to={`/seller/listings/${listing.id}`} className="seller-listing-cover">
                {listing.images[0] ? (
                  <img src={listing.images[0].image} alt="" loading="lazy" />
                ) : (
                  <span className="seller-listing-empty-cover">
                    <ImageIcon size={20} />
                    <small>{copy.noImage}</small>
                  </span>
                )}
              </Link>
              <div className="seller-listing-copy">
                <Link to={`/seller/listings/${listing.id}`} className="seller-listing-title">
                  {listing.book_title}
                </Link>
                <span>{listing.author}</span>
                <div className="seller-listing-meta">
                  <ConditionBadge label={formatCondition(listing.condition, t)} />
                  <span>{listing.book_edition.publisher}</span>
                  <span>
                    {listing.book_edition.edition_number} · {listing.book_edition.print_year ?? "—"}
                  </span>
                  <span>
                    {formatNumber(listing.images.length, locale)} {copy.imageCount}
                  </span>
                </div>
                <span className="small muted">
                  {copy.created}: {formatDateTime(listing.created_at, locale)}
                </span>
              </div>
              <div className="seller-listing-price">
                <Money rial={listing.price_rial} showToman />
                <ListingStatusBadge
                  status={listing.status}
                  label={formatListingStatus(listing.status, t)}
                />
              </div>
              <div className="seller-listing-actions">
                <Link
                  to={`/seller/listings/${listing.id}`}
                  className="btn btn-secondary btn-sm"
                >
                  <PencilLine size={14} /> {copy.edit}
                </Link>
                {(listing.status === "DRAFT" || listing.status === "UNAVAILABLE") && (
                  <Button
                    size="sm"
                    loading={busyId === listing.id}
                    onClick={() => void runAction(listing, "publish")}
                    icon={<Upload size={14} />}
                  >
                    {copy.publish}
                  </Button>
                )}
                {listing.status === "ACTIVE" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={busyId === listing.id}
                    onClick={() => void runAction(listing, "unavailable")}
                  >
                    {copy.unavailable}
                  </Button>
                )}
                {(listing.status === "ACTIVE" || listing.status === "UNAVAILABLE") && (
                  <Link
                    to={`/listings/${listing.id}`}
                    className="text-link small"
                  >
                    {copy.publicView} <ArrowUpRight size={12} />
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </SellerShell>
  );
}

function EditionPicker({
  editions,
  loading,
  error,
  selected,
  onSelect,
  onReload,
}: {
  editions: BookEdition[];
  loading: boolean;
  error: ApiError | null;
  selected: BookEdition | null;
  onSelect: (edition: BookEdition) => void;
  onReload: () => void;
}) {
  const { t, lang } = useI18n();
  if (loading) return <LoadingState rows={3} compact />;
  if (error) return <ErrorState error={error} onRetry={onReload} compact />;
  if (editions.length === 0) {
    return (
      <InlineNote tone="warn">
        {lang === "fa"
          ? "نسخه‌ای با این جست‌وجو پیدا نشد. عبارت دیگری امتحان کنید."
          : "No edition matched this search. Try another term."}
      </InlineNote>
    );
  }
  return (
    <ul className="edition-picker" role="listbox" aria-label={t("common.edition")}>
      {editions.map((edition) => {
        const active = selected?.id === edition.id;
        return (
          <li key={edition.id}>
            <button
              type="button"
              role="option"
              aria-selected={active}
              className={`edition-option ${active ? "selected" : ""}`}
              onClick={() => onSelect(edition)}
            >
              <span className="edition-option-mark">
                {active ? <CheckCircle2 size={17} /> : <BookOpenCheck size={17} />}
              </span>
              <div>
                <strong>{edition.book_title}</strong>
                <span>
                  {edition.publisher || "—"} · {edition.edition_number || "—"} ·{" "}
                  {edition.print_year ?? "—"}
                </span>
                <small dir="ltr">{edition.isbn || "—"}</small>
              </div>
              <Badge tone="neutral">{edition.language || "—"}</Badge>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function NewListingPage() {
  const { t, lang, locale } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");
  const debounced = useDebounced(query, 350);
  const [selected, setSelected] = useState<BookEdition | null>(null);
  const [condition, setCondition] = useState<ListingCondition>("GOOD");
  const [price, setPrice] = useState("");
  const [description, setDescription] = useState("");
  const [defects, setDefects] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [publishNow, setPublishNow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState("");
  const [error, setError] = useState<ApiError | null>(null);

  useDocumentTitle(lang === "fa" ? "آگهی تازه" : "New listing");

  const editionsState = useAsync(
    () =>
      catalogApi.editions({
        page_size: 30,
        search: debounced || undefined,
        ordering: "print_year",
      }),
    [debounced],
  );

  const copy = {
    fa: {
      eyebrow: "ثبت نسخه",
      title: "آگهی تازه",
      lede: "یک نسخهٔ واقعی از کاتالوگ انتخاب کنید، وضعیت و قیمت را وارد کنید و تصاویر واقعی کتاب را بارگذاری کنید.",
      gateTitle: "ساخت آگهی به تأیید دانشجویی نیاز دارد",
      gateBody: "حساب شما هنوز تأیید نشده است. سرور فقط برای دانشجویان تأییدشده آگهی می‌سازد؛ به‌جای نمایش فرم بی‌اثر، ابتدا تأیید را کامل کنید.",
      gateCta: "بارگذاری مدرک",
      stepEdition: "نسخهٔ کتاب",
      stepEditionBody: "جست‌وجو در عنوان، نویسنده، ناشر و شابک کاتالوگ واقعی.",
      searchPlaceholder: "عنوان، نویسنده، ناشر یا ISBN…",
      noSelection: "هنوز نسخه‌ای انتخاب نشده است",
      stepDetails: "جزئیات نسخه",
      condition: "وضعیت نسخه",
      price: "قیمت (ریال)",
      priceHint: "قیمت باید بین ۱ ریال و ۱۰¹³ ریال باشد؛ سرور همین را بررسی می‌کند.",
      description: "توضیح آگهی",
      descriptionPlaceholder: "وضعیت جلد، یادداشت‌ها، لوازم همراه…",
      defects: "عیب‌ها و ایرادها",
      defectsPlaceholder: "اگر عیبی دارد صادقانه بنویسید؛ اگر ندارد خالی بگذارید.",
      stepImages: "تصاویر",
      stepImagesBody: "JPEG، PNG یا WebP. سرور اندازه و ابعاد را بررسی می‌کند. اولین تصویر تصویر اصلی می‌شود.",
      chooseImages: "انتخاب تصاویر",
      files: "تصویر انتخاب‌شده",
      removeFile: "برداشتن",
      stepPublish: "انتشار",
      publishNow: "همین حالا منتشر شود",
      publishNote: "اگر منتشر نکنید، آگهی پیش‌نویس می‌ماند و بعداً از فهرست آگهی‌ها منتشر می‌شود.",
      create: "ساخت آگهی",
      creating: "در حال ساخت…",
      creatingListing: "ساخت پیش‌نویس…",
      uploading: "بارگذاری تصویر",
      publishing: "انتشار…",
      created: "آگهی ساخته شد.",
      createdDraft: "پیش‌نویس ساخته شد.",
      summary: "خلاصه",
      summaryEmpty: "پس از انتخاب نسخه، خلاصه اینجا می‌آید.",
      selectedEdition: "نسخهٔ انتخاب‌شده",
      missingEdition: "یک نسخه از کاتالوگ انتخاب کنید.",
      missingPrice: "قیمت معتبر وارد کنید.",
      priceError: "قیمت باید یک عدد مثبت باشد.",
      seller: "فروشنده",
      imagesLimit: "در هر بار آپلود، تصاویر یکی‌یکی ارسال می‌شوند. اگر آپلود یکی شکست بخورد، آگهی باقی می‌ماند.",
      optional: "اختیاری",
    },
    en: {
      eyebrow: "Register a copy",
      title: "New listing",
      lede: "Pick a real catalog edition, describe the copy and price, and upload real photos of the book.",
      gateTitle: "Student verification is required to create listings",
      gateBody: "Your account is not verified yet. The server only permits verified students to create listings; rather than show a dead form, complete verification first.",
      gateCta: "Upload your document",
      stepEdition: "Book edition",
      stepEditionBody: "Search the real catalog by title, author, publisher or ISBN.",
      searchPlaceholder: "Title, author, publisher or ISBN…",
      noSelection: "No edition selected yet",
      stepDetails: "Copy details",
      condition: "Copy condition",
      price: "Price (IRR)",
      priceHint: "The server enforces 1 to 10¹³ IRR.",
      description: "Listing description",
      descriptionPlaceholder: "Cover condition, notes, included items…",
      defects: "Defects",
      defectsPlaceholder: "Describe any defect honestly; leave blank if none.",
      stepImages: "Photos",
      stepImagesBody: "JPEG, PNG or WebP. The server validates size and dimensions. The first image becomes primary.",
      chooseImages: "Choose images",
      files: "Selected image",
      removeFile: "Remove",
      stepPublish: "Publishing",
      publishNow: "Publish immediately",
      publishNote: "If you don't publish it, the listing stays a draft and can be published later from the listings page.",
      create: "Create listing",
      creating: "Creating…",
      creatingListing: "Creating draft…",
      uploading: "Uploading image",
      publishing: "Publishing…",
      created: "Listing created.",
      createdDraft: "Draft created.",
      summary: "Summary",
      summaryEmpty: "The summary appears after choosing an edition.",
      selectedEdition: "Selected edition",
      missingEdition: "Choose a catalog edition.",
      missingPrice: "Enter a valid price.",
      priceError: "Price must be a positive number.",
      seller: "Seller",
      imagesLimit: "Images upload one at a time. If one fails, the listing remains.",
      optional: "optional",
    },
  }[lang];

  if (user && user.profile_status !== "VERIFIED") {
    return (
      <SellerShell active="listings">
        <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />
        <div className="state-block state-locked">
          <div className="state-icon">
            <LockKeyhole size={24} />
          </div>
          <Badge tone="warning">{t("verification.PENDING")}</Badge>
          <h3>{copy.gateTitle}</h3>
          <p>{copy.gateBody}</p>
          <Link to="/account/verification" className="btn btn-primary">
            {copy.gateCta} <ArrowUpRight size={15} />
          </Link>
        </div>
      </SellerShell>
    );
  }

  const priceNumber = Number(price);
  const priceValid = Number.isFinite(priceNumber) && priceNumber >= 1;
  const canSubmit = Boolean(selected) && priceValid && !busy;

  const submit = async () => {
    if (!selected) {
      setError(new ApiError(copy.missingEdition));
      return;
    }
    if (!priceValid) {
      setError(new ApiError(copy.priceError));
      return;
    }
    setBusy(true);
    setError(null);
    let listing: Listing | null = null;
    try {
      setStage(copy.creatingListing);
      listing = await listingsApi.create({
        book_edition: selected.id,
        condition,
        description: description.trim(),
        defects_description: defects.trim(),
        price_rial: Math.round(priceNumber),
      });
      for (let index = 0; index < files.length; index += 1) {
        setStage(`${copy.uploading} ${index + 1}/${files.length}`);
        try {
          await listingsApi.uploadImage(listing.id, files[index], {
            isPrimary: index === 0,
            sortOrder: index,
          });
        } catch (caught) {
          toast.push(
            caught instanceof ApiError
              ? `${files[index].name}: ${caught.message}`
              : `${files[index].name}: ${t("state.errorBody")}`,
            "info",
          );
        }
      }
      if (publishNow) {
        setStage(copy.publishing);
        await listingsApi.publish(listing.id);
      }
      toast.push(publishNow ? copy.created : copy.createdDraft, "success");
      navigate(`/seller/listings/${listing.id}`);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught : new ApiError(t("state.errorBody")));
      if (listing) {
        navigate(`/seller/listings/${listing.id}`);
      }
    } finally {
      setBusy(false);
      setStage("");
    }
  };

  return (
    <SellerShell active="listings">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />

      <div className="listing-builder">
        <div className="listing-builder-main">
          <section className="builder-card">
            <div className="builder-step">
              <span className="builder-num">1</span>
              <div>
                <h2>{copy.stepEdition}</h2>
                <p>{copy.stepEditionBody}</p>
              </div>
            </div>
            <div className="edition-search">
              <input
                className="input"
                type="search"
                value={query}
                placeholder={copy.searchPlaceholder}
                aria-label={copy.stepEdition}
                onChange={(event) => setQuery(event.target.value)}
              />
              {selected && (
                <Badge tone="success">
                  <CheckCircle2 size={12} /> {selected.book_title}
                </Badge>
              )}
            </div>
            <EditionPicker
              editions={editionsState.data?.results ?? []}
              loading={editionsState.loading}
              error={editionsState.error}
              selected={selected}
              onSelect={setSelected}
              onReload={editionsState.reload}
            />
          </section>

          <section className={`builder-card ${!selected ? "muted" : ""}`}>
            <div className="builder-step">
              <span className="builder-num">2</span>
              <div>
                <h2>{copy.stepDetails}</h2>
              </div>
            </div>
            <div className="form-grid two">
              <SelectField
                label={copy.condition}
                value={condition}
                onChange={(event) => setCondition(event.target.value as ListingCondition)}
              >
                {CONDITIONS.map((value) => (
                  <option key={value} value={value}>
                    {formatCondition(value, t)}
                  </option>
                ))}
              </SelectField>
              <TextField
                label={copy.price}
                value={price}
                onChange={(event) => setPrice(event.target.value.replace(/[^\d]/g, ""))}
                inputMode="numeric"
                dir="ltr"
                hint={copy.priceHint}
                error={fieldError(error, "price_rial")}
                required
              />
            </div>
            <TextAreaField
              label={copy.description}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={4}
              maxLength={5000}
              placeholder={copy.descriptionPlaceholder}
              error={fieldError(error, "description")}
            />
            <TextAreaField
              label={`${copy.defects} (${copy.optional})`}
              value={defects}
              onChange={(event) => setDefects(event.target.value)}
              rows={3}
              maxLength={2000}
              placeholder={copy.defectsPlaceholder}
              error={fieldError(error, "defects_description")}
            />
          </section>

          <section className={`builder-card ${!selected ? "muted" : ""}`}>
            <div className="builder-step">
              <span className="builder-num">3</span>
              <div>
                <h2>{copy.stepImages}</h2>
                <p>{copy.stepImagesBody}</p>
              </div>
            </div>
            <div className="image-drop">
              <Camera size={24} />
              <div>
                <strong>
                  {files.length > 0
                    ? `${formatNumber(files.length, locale)} ${copy.files}`
                    : copy.chooseImages}
                </strong>
                <span>JPEG · PNG · WebP</span>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                aria-label={copy.chooseImages}
                onChange={(event) => {
                  const next = Array.from(event.target.files ?? []);
                  setFiles((current) => [...current, ...next].slice(0, 8));
                  if (fileRef.current) fileRef.current.value = "";
                }}
              />
              <Button
                variant="secondary"
                size="sm"
                icon={<Upload size={14} />}
                onClick={() => fileRef.current?.click()}
              >
                {copy.chooseImages}
              </Button>
            </div>
            {files.length > 0 && (
              <ul className="file-list">
                {files.map((file, index) => (
                  <li key={`${file.name}-${index}`}>
                    <span className="file-order">{index + 1}</span>
                    <span className="file-name">{file.name}</span>
                    <span className="small muted">
                      {Math.round(file.size / 1024)} KB
                    </span>
                    <button
                      type="button"
                      className="text-link danger-link small"
                      onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                    >
                      <Trash2 size={13} /> {copy.removeFile}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <InlineNote tone="info">{copy.imagesLimit}</InlineNote>
          </section>

          <section className="builder-card">
            <div className="builder-step">
              <span className="builder-num">4</span>
              <div>
                <h2>{copy.stepPublish}</h2>
              </div>
            </div>
            <label className="toggle-row">
              <input
                type="checkbox"
                checked={publishNow}
                onChange={(event) => setPublishNow(event.target.checked)}
              />
              <span>
                <strong>{copy.publishNow}</strong>
                <small>{copy.publishNote}</small>
              </span>
            </label>
            {error && (
              <InlineNote tone="danger">
                {error.message}
                {error.details && typeof error.details === "object" ? (
                  <div className="small">{JSON.stringify(error.details)}</div>
                ) : null}
              </InlineNote>
            )}
            <Button
              size="lg"
              className="btn-block"
              disabled={!canSubmit}
              loading={busy}
              onClick={() => void submit()}
              icon={<Store size={16} />}
            >
              {busy ? stage || copy.creating : copy.create}
            </Button>
          </section>
        </div>

        <aside className="listing-builder-side">
          <div className="builder-summary">
            <span className="eyebrow">
              <ReceiptText size={14} /> {copy.summary}
            </span>
            {selected ? (
              <>
                <div className="builder-summary-cover">
                  <BookOpenCheck size={30} />
                </div>
                <strong>{selected.book_title}</strong>
                <span>{selected.publisher || "—"}</span>
                <DataRow label={t("common.edition")}>{selected.edition_number || "—"}</DataRow>
                <DataRow label={t("common.year")}>{selected.print_year ?? "—"}</DataRow>
                <DataRow label={t("common.isbn")}>
                  <span dir="ltr">{selected.isbn || "—"}</span>
                </DataRow>
                <DataRow label={copy.condition}>{formatCondition(condition, t)}</DataRow>
                <div className="summary-total">
                  <span>{t("common.price")}</span>
                  <Money rial={priceValid ? priceNumber : null} showToman />
                </div>
              </>
            ) : (
              <p className="small muted">{copy.summaryEmpty}</p>
            )}
            <div className="builder-summary-meta">
              <DataRow label={copy.seller}>{user?.full_name ?? "—"}</DataRow>
              <Badge tone={user?.profile_status === "VERIFIED" ? "success" : "warning"}>
                {user?.profile_status === "VERIFIED"
                  ? t("verification.VERIFIED")
                  : t("verification.UNVERIFIED")}
              </Badge>
            </div>
          </div>
          <div className="builder-checklist">
            <h3>
              <ShieldCheck size={15} /> {lang === "fa" ? "پیش از انتشار" : "Before publishing"}
            </h3>
            <ul>
              <li className={selected ? "done" : ""}>
                <CheckCircle2 size={13} /> {copy.selectedEdition}
              </li>
              <li className={priceValid ? "done" : ""}>
                <CheckCircle2 size={13} /> {copy.price}
              </li>
              <li className={files.length > 0 ? "done" : ""}>
                <CheckCircle2 size={13} /> {copy.stepImages}
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </SellerShell>
  );
}

export function SellerListingEditorPage() {
  const { id } = useParams();
  const { t, lang, locale } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [condition, setCondition] = useState<ListingCondition>("GOOD");
  const [price, setPrice] = useState("");
  const [description, setDescription] = useState("");
  const [defects, setDefects] = useState("");
  const [busy, setBusy] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState<"publish" | "unavailable" | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [removeTarget, setRemoveTarget] = useState<number | null>(null);

  const state = useAsync(() => listingsApi.detail(id ?? ""), [id]);
  useDocumentTitle(lang === "fa" ? "ویرایش آگهی" : "Edit listing");

  const copy = {
    fa: {
      eyebrow: "ویرایش نسخه",
      title: "ویرایش آگهی",
      lede: "فقط مالک آگهی می‌تواند آن را ویرایش کند. آگهی رزرو، فروخته‌شده یا حذف‌شده قابل ویرایش نیست.",
      back: "بازگشت به آگهی‌ها",
      details: "جزئیات نسخه",
      condition: "وضعیت",
      price: "قیمت (ریال)",
      description: "توضیح",
      defects: "عیب‌ها",
      save: "ذخیرهٔ تغییرات",
      saving: "در حال ذخیره…",
      saved: "تغییرات ذخیره شد.",
      images: "تصاویر",
      imagesBody: "تصویر اصلی در کارت آگهی نمایش داده می‌شود. حداکثر تعداد را سرور تعیین می‌کند.",
      upload: "افزودن تصویر",
      uploading: "در حال بارگذاری…",
      primary: "اصلی",
      deleteImage: "حذف تصویر",
      deleteTitle: "حذف تصویر",
      deleteBody: "این تصویر از آگهی حذف می‌شود. این اقدام قابل بازگشت نیست.",
      publish: "انتشار آگهی",
      unavailable: "خروج از دسترس",
      published: "آگهی منتشر شد.",
      unpublished: "آگهی از دسترس خارج شد.",
      status: "وضعیت آگهی",
      public: "نمای عمومی",
      book: "کتاب",
      edition: "نسخه",
      publisher: "ناشر",
      year: "سال",
      seller: "فروشنده",
      notOwner: "این آگهی متعلق به حساب شما نیست",
      notOwnerBody: "ویرایش فقط برای فروشندهٔ آگهی مجاز است.",
      frozen: "این آگهی در وضعیت فعلی قابل ویرایش نیست.",
      noImage: "هنوز تصویری بارگذاری نشده است.",
      imageHint: "JPEG، PNG یا WebP",
      created: "ساخت",
      publishedAt: "انتشار",
      soldAt: "فروش",
      warnPublish: "انتشار آگهی آن را در بازار عمومی نمایان می‌کند.",
      orderNote: "سفارش‌های مرتبط را از صفحهٔ سفارش‌های فروش پیگیری کنید.",
    },
    en: {
      eyebrow: "Edit copy",
      title: "Edit listing",
      lede: "Only the listing owner can edit it. Reserved, sold or removed listings are frozen.",
      back: "Back to listings",
      details: "Copy details",
      condition: "Condition",
      price: "Price (IRR)",
      description: "Description",
      defects: "Defects",
      save: "Save changes",
      saving: "Saving…",
      saved: "Changes saved.",
      images: "Photos",
      imagesBody: "The primary image is used on listing cards. The server enforces the maximum count.",
      upload: "Add image",
      uploading: "Uploading…",
      primary: "Primary",
      deleteImage: "Delete image",
      deleteTitle: "Delete image",
      deleteBody: "This image is removed from the listing. This cannot be undone.",
      publish: "Publish listing",
      unavailable: "Take offline",
      published: "Listing published.",
      unpublished: "Listing taken offline.",
      status: "Listing status",
      public: "Public view",
      book: "Book",
      edition: "Edition",
      publisher: "Publisher",
      year: "Year",
      seller: "Seller",
      notOwner: "This listing does not belong to you",
      notOwnerBody: "Only the seller of this listing may edit it.",
      frozen: "This listing cannot be edited in its current state.",
      noImage: "No image has been uploaded yet.",
      imageHint: "JPEG, PNG or WebP",
      created: "Created",
      publishedAt: "Published",
      soldAt: "Sold",
      warnPublish: "Publishing exposes the listing in the public market.",
      orderNote: "Track related orders from the seller orders page.",
    },
  }[lang];

  useEffect(() => {
    if (!state.data) return;
    setCondition(state.data.condition);
    setPrice(String(state.data.price_rial));
    setDescription(state.data.description);
    setDefects(state.data.defects_description);
  }, [state.data]);

  if (state.loading) {
    return (
      <SellerShell active="listings">
        <LoadingState rows={5} />
      </SellerShell>
    );
  }
  if (state.error || !state.data) {
    return (
      <SellerShell active="listings">
        <ErrorState error={state.error} onRetry={state.reload} />
      </SellerShell>
    );
  }

  const listing = state.data;
  if (!user || listing.seller.id !== user.id) {
    return (
      <SellerShell active="listings">
        <EmptyState
          title={copy.notOwner}
          body={copy.notOwnerBody}
          icon={<LockKeyhole size={24} />}
          action={
            <Link to="/seller/listings" className="btn btn-secondary btn-sm">
              {copy.back}
            </Link>
          }
        />
      </SellerShell>
    );
  }

  const frozen = ["RESERVED", "SOLD", "REMOVED"].includes(listing.status);
  const canPublish = ["DRAFT", "UNAVAILABLE"].includes(listing.status);
  const canUnavailable = listing.status === "ACTIVE";
  const canEditImages = !["SOLD", "REMOVED"].includes(listing.status);

  const save = async () => {
    const numeric = Number(price);
    if (!Number.isFinite(numeric) || numeric < 1) {
      setError(new ApiError(copy.price));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await listingsApi.update(listing.id, {
        condition,
        description: description.trim(),
        defects_description: defects.trim(),
        price_rial: Math.round(numeric),
      });
      toast.push(copy.saved, "success");
      state.reload();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught : new ApiError(t("state.errorBody")));
    } finally {
      setBusy(false);
    }
  };

  const runState = async (action: "publish" | "unavailable") => {
    setActionBusy(action);
    try {
      if (action === "publish") {
        await listingsApi.publish(listing.id);
        toast.push(copy.published, "success");
      } else {
        await listingsApi.markUnavailable(listing.id);
        toast.push(copy.unpublished, "info");
      }
      state.reload();
    } catch (caught) {
      toast.push(
        caught instanceof ApiError ? caught.message : t("state.errorBody"),
        "error",
      );
    } finally {
      setActionBusy(null);
    }
  };

  const upload = async (file: File) => {
    setImageBusy(true);
    try {
      await listingsApi.uploadImage(listing.id, file, {
        isPrimary: listing.images.length === 0,
        sortOrder: listing.images.length,
      });
      toast.push(copy.upload, "success");
      state.reload();
    } catch (caught) {
      toast.push(
        caught instanceof ApiError ? caught.message : t("state.errorBody"),
        "error",
      );
    } finally {
      setImageBusy(false);
    }
  };

  const removeImage = async () => {
    if (removeTarget === null) return;
    setImageBusy(true);
    try {
      await listingsApi.deleteImage(listing.id, removeTarget);
      toast.push(copy.deleteImage, "info");
      setRemoveTarget(null);
      state.reload();
    } catch (caught) {
      toast.push(
        caught instanceof ApiError ? caught.message : t("state.errorBody"),
        "error",
      );
    } finally {
      setImageBusy(false);
    }
  };

  return (
    <SellerShell active="listings">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={listing.book_title}
        description={copy.lede}
        actions={
          <>
            <ListingStatusBadge
              status={listing.status}
              label={formatListingStatus(listing.status, t)}
            />
            {listing.status === "ACTIVE" && (
              <Link to={`/listings/${listing.id}`} className="btn btn-secondary btn-sm">
                {copy.public} <ArrowUpRight size={14} />
              </Link>
            )}
          </>
        }
      />

      <Link to="/seller/listings" className="back-link">
        {copy.back}
      </Link>

      {frozen && <InlineNote tone="warn">{copy.frozen}</InlineNote>}

      <div className="listing-editor-grid">
        <div className="listing-editor-main">
          <section className="builder-card">
            <div className="info-card-head">
              <PencilLine size={18} />
              <h2>{copy.details}</h2>
            </div>
            <div className="form-grid two">
              <SelectField
                label={copy.condition}
                value={condition}
                disabled={frozen}
                onChange={(event) => setCondition(event.target.value as ListingCondition)}
              >
                {CONDITIONS.map((value) => (
                  <option key={value} value={value}>
                    {formatCondition(value, t)}
                  </option>
                ))}
              </SelectField>
              <TextField
                label={copy.price}
                value={price}
                disabled={frozen}
                inputMode="numeric"
                dir="ltr"
                onChange={(event) => setPrice(event.target.value.replace(/[^\d]/g, ""))}
                error={fieldError(error, "price_rial")}
              />
            </div>
            <TextAreaField
              label={copy.description}
              value={description}
              disabled={frozen}
              rows={4}
              maxLength={5000}
              onChange={(event) => setDescription(event.target.value)}
              error={fieldError(error, "description")}
            />
            <TextAreaField
              label={copy.defects}
              value={defects}
              disabled={frozen}
              rows={3}
              maxLength={2000}
              onChange={(event) => setDefects(event.target.value)}
              error={fieldError(error, "defects_description")}
            />
            {error && (
              <InlineNote tone="danger">
                {error.message}
                {error.details ? ` ${JSON.stringify(error.details)}` : ""}
              </InlineNote>
            )}
            <div className="builder-actions">
              <Button
                loading={busy}
                disabled={frozen}
                onClick={() => void save()}
                icon={<CheckCircle2 size={16} />}
              >
                {busy ? copy.saving : copy.save}
              </Button>
              {canPublish && (
                <Button
                  variant="secondary"
                  loading={actionBusy === "publish"}
                  onClick={() => void runState("publish")}
                  icon={<Upload size={15} />}
                >
                  {copy.publish}
                </Button>
              )}
              {canUnavailable && (
                <Button
                  variant="ghost"
                  loading={actionBusy === "unavailable"}
                  onClick={() => void runState("unavailable")}
                >
                  {copy.unavailable}
                </Button>
              )}
            </div>
          </section>

          <section className="builder-card">
            <div className="info-card-head">
              <Camera size={18} />
              <h2>{copy.images}</h2>
            </div>
            <p className="small muted">{copy.imagesBody}</p>
            {listing.images.length === 0 ? (
              <InlineNote tone="warn">{copy.noImage}</InlineNote>
            ) : (
              <ul className="listing-image-grid">
                {listing.images.map((image) => (
                  <li key={image.id}>
                    <img src={image.image} alt="" loading="lazy" />
                    <div className="listing-image-meta">
                      {image.is_primary && <Badge tone="success">{copy.primary}</Badge>}
                      <button
                        type="button"
                        className="text-link danger-link small"
                        disabled={!canEditImages || imageBusy}
                        onClick={() => setRemoveTarget(image.id)}
                      >
                        <Trash2 size={13} /> {copy.deleteImage}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {canEditImages && (
              <div className="image-drop compact">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label={copy.upload}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void upload(file);
                    if (fileRef.current) fileRef.current.value = "";
                  }}
                />
                <ImageIcon size={20} />
                <div>
                  <strong>{imageBusy ? copy.uploading : copy.upload}</strong>
                  <span>{copy.imageHint}</span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={imageBusy}
                  icon={<Upload size={14} />}
                  onClick={() => fileRef.current?.click()}
                >
                  {copy.upload}
                </Button>
              </div>
            )}
          </section>
        </div>

        <aside className="listing-editor-side">
          <div className="builder-summary">
            <span className="eyebrow">
              <Layers size={14} /> {copy.book}
            </span>
            <strong>{listing.book_title}</strong>
            <span>{listing.author}</span>
            <DataRow label={copy.edition}>{listing.book_edition.edition_number || "—"}</DataRow>
            <DataRow label={copy.publisher}>{listing.book_edition.publisher || "—"}</DataRow>
            <DataRow label={copy.year}>{listing.book_edition.print_year ?? "—"}</DataRow>
            <DataRow label={t("common.isbn")}>
              <span dir="ltr">{listing.book_edition.isbn || "—"}</span>
            </DataRow>
            <DataRow label={copy.status}>
              <ListingStatusBadge
                status={listing.status}
                label={formatListingStatus(listing.status, t)}
              />
            </DataRow>
            <DataRow label={copy.created}>{formatDateTime(listing.created_at, locale)}</DataRow>
            {listing.published_at && (
              <DataRow label={copy.publishedAt}>
                {formatDateTime(listing.published_at, locale)}
              </DataRow>
            )}
            {listing.sold_at && (
              <DataRow label={copy.soldAt}>{formatDateTime(listing.sold_at, locale)}</DataRow>
            )}
            <InlineNote tone="info">{copy.orderNote}</InlineNote>
          </div>
        </aside>
      </div>

      <Modal
        open={removeTarget !== null}
        onClose={() => setRemoveTarget(null)}
        title={copy.deleteTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRemoveTarget(null)}>
              {t("action.cancel")}
            </Button>
            <Button variant="danger" loading={imageBusy} onClick={() => void removeImage()}>
              {copy.deleteImage}
            </Button>
          </>
        }
      >
        <p className="modal-lede">{copy.deleteBody}</p>
      </Modal>
    </SellerShell>
  );
}

export function SellerOrdersPage() {
  const { t, lang, locale } = useI18n();
  const { user } = useAuth();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  useDocumentTitle(lang === "fa" ? "سفارش‌های فروش" : "Sale orders");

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
      eyebrow: "سفارش‌های ورودی",
      title: "سفارش‌های فروش",
      lede: "سفارش‌هایی که خریدار برای آگهی‌های شما ثبت کرده است. وضعیت و شمارهٔ تماس را فقط سرور تعیین می‌کند.",
      all: "همه",
      filter: "وضعیت",
      empty: "سفارش فروشی در این نما نیست",
      emptyBody: "وقتی خریداری سفارش دهد، اینجا ظاهر می‌شود.",
      order: "سفارش",
      book: "کتاب",
      buyer: "خریدار",
      total: "مبلغ",
      payment: "پرداخت",
      created: "ثبت",
      open: "جزئیات",
      note: "در API فعلی فروشنده اقدام پذیرش یا تحویل جدا ندارد. پس از پرداخت تأییدشده، سفارش آماده تحویل می‌شود و شماره‌های تماس از سرور نمایش داده می‌شوند.",
      statsAll: "کل",
      statsAwaiting: "در انتظار پرداخت",
      statsPaid: "پرداخت‌شده",
      statsCompleted: "تکمیل‌شده",
      buyerPhone: "تماس خریدار پس از پرداخت",
      orderLink: "باز کردن سفارش",
    },
    en: {
      eyebrow: "Order inbox",
      title: "Sale orders",
      lede: "Orders buyers placed on your listings. Status and contact numbers are decided by the server only.",
      all: "All",
      filter: "Status",
      empty: "No sale order in this view",
      emptyBody: "Orders appear here when a buyer places one.",
      order: "Order",
      book: "Book",
      buyer: "Buyer",
      total: "Amount",
      payment: "Payment",
      created: "Created",
      open: "Details",
      note: "The current API has no separate seller acceptance or handover action. After payment is verified the order becomes ready and the server exposes contact numbers.",
      statsAll: "Total",
      statsAwaiting: "Awaiting payment",
      statsPaid: "Paid",
      statsCompleted: "Completed",
      buyerPhone: "Buyer contact after payment",
      orderLink: "Open order",
    },
  }[lang];

  const allOrders = useMemo(
    () => (state.data?.results ?? []).filter((order) => order.seller?.id === user?.id),
    [state.data, user],
  );
  const counts = {
    all: allOrders.length,
    awaiting: allOrders.filter((order) => order.status === "AWAITING_PAYMENT").length,
    paid: allOrders.filter((order) => order.status === "PAID").length,
    completed: allOrders.filter((order) => order.status === "COMPLETED").length,
  };

  return (
    <SellerShell active="orders">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />

      <div className="seller-stats compact">
        <Stat label={copy.statsAll} value={formatNumber(counts.all, locale)} />
        <Stat label={copy.statsAwaiting} value={formatNumber(counts.awaiting, locale)} tone="warn" />
        <Stat label={copy.statsPaid} value={formatNumber(counts.paid, locale)} tone="accent" />
        <Stat label={copy.statsCompleted} value={formatNumber(counts.completed, locale)} />
      </div>

      <InlineNote tone="info">{copy.note}</InlineNote>

      <div className="seller-toolbar">
        <label className="toolbar-select">
          <span>{copy.filter}</span>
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
            ].map((entry) => (
              <option key={entry} value={entry}>
                {formatOrderStatus(entry, t)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {state.loading ? (
        <LoadingState rows={5} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : allOrders.length === 0 ? (
        <EmptyState
          title={copy.empty}
          body={copy.emptyBody}
          icon={<Package size={24} />}
        />
      ) : (
        <>
          <div className="seller-order-table-wrap">
            <table className="data-table seller-order-table">
              <thead>
                <tr>
                  <th>{copy.order}</th>
                  <th>{copy.book}</th>
                  <th>{copy.buyer}</th>
                  <th>{copy.total}</th>
                  <th>{copy.payment}</th>
                  <th>{copy.created}</th>
                  <th aria-label={copy.open} />
                </tr>
              </thead>
              <tbody>
                {allOrders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <span className="mono small">{order.id.slice(0, 8)}…</span>
                      <OrderStatusBadge
                        status={order.status}
                        label={formatOrderStatus(order.status, t)}
                      />
                    </td>
                    <td>
                      <strong>{order.item.title_snapshot}</strong>
                      <span className="small muted">
                        {formatNumber(order.item.quantity, locale)} ×{" "}
                        {formatMoney(order.item.unit_price_rial, locale, t("common.rial"))}
                      </span>
                    </td>
                    <td>
                      <strong>{order.buyer.display_name}</strong>
                      <span className="small muted">
                        {order.buyer_phone ?? copy.buyerPhone}
                      </span>
                    </td>
                    <td>
                      <Money rial={order.total_amount_rial} showToman />
                    </td>
                    <td>
                      <Badge
                        tone={
                          order.payment_status === "VERIFIED" ? "success" : "muted"
                        }
                      >
                        {formatPaymentStatus(order.payment_status, t)}
                      </Badge>
                    </td>
                    <td>
                      <span className="small">{formatDateTime(order.created_at, locale)}</span>
                    </td>
                    <td>
                      <Link
                        to={`/account/orders/${order.id}`}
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
    </SellerShell>
  );
}

export function SellerPayoutsPage() {
  const { t, lang, locale } = useI18n();
  const toast = useToast();
  const [iban, setIban] = useState("");
  const [holder, setHolder] = useState("");
  const [bankName, setBankName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [showForm, setShowForm] = useState(false);

  useDocumentTitle(lang === "fa" ? "تسویه و حساب بانکی" : "Payouts & bank");

  const state = useAsync(async () => {
    const [payouts, banks] = await Promise.all([
      sellerApi.payouts({ page_size: 100 }),
      sellerApi.bankAccounts(),
    ]);
    return { payouts, banks };
  }, []);

  const copy = {
    fa: {
      eyebrow: "مالی فروشنده",
      title: "تسویه و حساب بانکی",
      lede: "تسویه‌ها از دفتر مالی سرور خوانده می‌شوند. افزودن حساب بانکی، فرایند تأیید ارائه‌دهنده را آغاز می‌کند.",
      addBank: "افزودن حساب بانکی",
      bankTitle: "حساب‌های بانکی",
      bankBody: "شمارهٔ شبا در پاسخ سرور ماسک می‌شود. وضعیت تأیید و پیش‌فرض بودن را سرور تعیین می‌کند.",
      iban: "شبا (IR…)",
      holder: "نام صاحب حساب",
      bank: "نام بانک",
      submit: "ثبت حساب",
      submitting: "در حال ثبت…",
      submitted: "حساب ثبت شد و در انتظار تأیید است.",
      default: "پیش‌فرض",
      verified: "تأییدشده",
      rejected: "ردشده",
      pending: "در انتظار تأیید",
      noBank: "هنوز حساب بانکی ثبت نشده است",
      noBankBody: "برای دریافت تسویه، حساب بانکی به نام خودتان اضافه کنید.",
      payouts: "تسویه‌ها",
      payoutsBody: "هر ردیف یک تسویهٔ واقعی برای سفارش است.",
      noPayouts: "تسویه‌ای ثبت نشده است",
      noPayoutsBody: "پس از تکمیل سفارش‌های فروش، تسویه‌ها اینجا ظاهر می‌شوند.",
      status: "وضعیت",
      amount: "مبلغ",
      commission: "کمیسیون",
      ibanMasked: "شبا",
      holderSnapshot: "صاحب حساب",
      bankSnapshot: "بانک",
      created: "ثبت",
      paidAt: "پرداخت",
      order: "سفارش",
      failure: "علت ناموفق بودن",
      hold: "علت نگه‌داشتن",
      note: "پردازش تسویه فقط با مدیریت است. این صفحه هیچ دکمهٔ پرداخت جعلی ندارد.",
      totalPaid: "جمع پرداخت‌شده",
      totalPending: "در انتظار",
      accountWarn: "فرایند تأیید حساب در محیط توسعه ممکن است به ارائه‌دهندهٔ بیرونی وصل نباشد؛ وضعیت واقعی سرور نمایش داده می‌شود.",
      required: "شبا، نام صاحب حساب و نام بانک را کامل کنید.",
      formHint: "شبا با IR شروع می‌شود؛ فاصله‌ها را حذف کنید.",
      bankCount: "حساب",
      payoutCount: "تسویه",
    },
    en: {
      eyebrow: "Seller finance",
      title: "Payouts & bank",
      lede: "Payouts are read from the server ledger. Adding a bank account starts the provider verification flow.",
      addBank: "Add bank account",
      bankTitle: "Bank accounts",
      bankBody: "The server masks the IBAN in responses. Verification and default status are server-decided.",
      iban: "IBAN (IR…)",
      holder: "Account holder name",
      bank: "Bank name",
      submit: "Register account",
      submitting: "Registering…",
      submitted: "Account registered and awaiting verification.",
      default: "Default",
      verified: "Verified",
      rejected: "Rejected",
      pending: "Awaiting verification",
      noBank: "No bank account registered",
      noBankBody: "Add a bank account in your own name to receive payouts.",
      payouts: "Payouts",
      payoutsBody: "Each row is a real order payout.",
      noPayouts: "No payouts recorded",
      noPayoutsBody: "Payouts appear after sale orders are completed.",
      status: "Status",
      amount: "Amount",
      commission: "Commission",
      ibanMasked: "IBAN",
      holderSnapshot: "Holder",
      bankSnapshot: "Bank",
      created: "Created",
      paidAt: "Paid",
      order: "Order",
      failure: "Failure reason",
      hold: "Hold reason",
      note: "Payout processing is admin-only. This page has no fake payment button.",
      totalPaid: "Total paid",
      totalPending: "Pending",
      accountWarn: "Account verification may not reach an external provider in development; the real server status is shown.",
      required: "Complete IBAN, holder name and bank name.",
      formHint: "Start with IR and remove spaces.",
      bankCount: "accounts",
      payoutCount: "payouts",
    },
  }[lang];

  const payouts: SellerPayout[] = state.data?.payouts.results ?? [];
  const banks: BankAccount[] = state.data?.banks.results ?? [];
  const paidTotal = payouts
    .filter((payout) => payout.status === "PAID")
    .reduce((sum, payout) => sum + payout.amount_rial, 0);
  const pendingTotal = payouts
    .filter((payout) => payout.status !== "PAID" && payout.status !== "CANCELLED")
    .reduce((sum, payout) => sum + payout.amount_rial, 0);
  const verifiedDefault = banks.find((bank) => bank.is_default && bank.status === "VERIFIED");

  const submit = async () => {
    if (!iban.trim() || !holder.trim() || !bankName.trim()) {
      setError(new ApiError(copy.required));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await sellerApi.createBankAccount({
        iban: iban.replace(/\s+/g, "").toUpperCase(),
        account_holder_name: holder.trim(),
        bank_name: bankName.trim(),
      });
      toast.push(copy.submitted, "success");
      setIban("");
      setHolder("");
      setBankName("");
      setShowForm(false);
      state.reload();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught : new ApiError(t("state.errorBody")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SellerShell active="payouts">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.lede}
        actions={
          <Button onClick={() => setShowForm(true)} icon={<Plus size={15} />}>
            {copy.addBank}
          </Button>
        }
      />

      {state.loading ? (
        <LoadingState rows={5} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : (
        <>
          <div className="seller-stats compact">
            <Stat
              label={copy.totalPaid}
              value={<Money rial={paidTotal} showToman />}
              hint={`${formatNumber(payouts.filter((p) => p.status === "PAID").length, locale)} ${copy.payoutCount}`}
              tone="accent"
            />
            <Stat
              label={copy.totalPending}
              value={<Money rial={pendingTotal} showToman />}
              tone={pendingTotal > 0 ? "warn" : "default"}
            />
            <Stat
              label={copy.bankTitle}
              value={formatNumber(banks.length, locale)}
              hint={
                verifiedDefault
                  ? `${verifiedDefault.bank_name} · ${verifiedDefault.iban_masked}`
                  : copy.noBank
              }
            />
          </div>

          <InlineNote tone="info">{copy.note}</InlineNote>
          <InlineNote tone="warn">{copy.accountWarn}</InlineNote>

          <div className="payout-layout">
            <section className="seller-panel">
              <div className="seller-panel-head">
                <div className="info-card-head">
                  <Banknote size={18} />
                  <h2>{copy.bankTitle}</h2>
                </div>
              </div>
              <p className="small muted">{copy.bankBody}</p>
              {banks.length === 0 ? (
                <EmptyState
                  compact
                  title={copy.noBank}
                  body={copy.noBankBody}
                  icon={<CreditCard size={22} />}
                  action={
                    <Button size="sm" variant="secondary" onClick={() => setShowForm(true)}>
                      {copy.addBank}
                    </Button>
                  }
                />
              ) : (
                <ul className="bank-list">
                  {banks.map((bank) => (
                    <li key={bank.id} className="bank-row">
                      <span className="bank-mark">
                        <Banknote size={19} />
                      </span>
                      <div className="bank-row-copy">
                        <strong>{bank.bank_name || "—"}</strong>
                        <span dir="ltr">{bank.iban_masked}</span>
                        <span className="small muted">{bank.account_holder_name}</span>
                        {bank.rejection_reason && (
                          <span className="small danger-text">{bank.rejection_reason}</span>
                        )}
                      </div>
                      <div className="bank-row-badges">
                        {bank.is_default && <Badge tone="info">{copy.default}</Badge>}
                        <Badge
                          tone={
                            bank.status === "VERIFIED"
                              ? "success"
                              : bank.status === "REJECTED"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {bank.status_display}
                        </Badge>
                        {bank.verified_at && (
                          <span className="small muted">
                            {formatDateTime(bank.verified_at, locale)}
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="seller-panel">
              <div className="seller-panel-head">
                <div className="info-card-head">
                  <Wallet size={18} />
                  <h2>{copy.payouts}</h2>
                </div>
              </div>
              <p className="small muted">{copy.payoutsBody}</p>
              {payouts.length === 0 ? (
                <EmptyState
                  compact
                  title={copy.noPayouts}
                  body={copy.noPayoutsBody}
                  icon={<ReceiptText size={22} />}
                />
              ) : (
                <ul className="payout-list">
                  {payouts.map((payout) => (
                    <li key={payout.id} className="payout-row">
                      <div className="payout-row-head">
                        <span className="mono small">{payout.id.slice(0, 8)}…</span>
                        <Badge
                          tone={
                            payout.status === "PAID"
                              ? "success"
                              : payout.status === "FAILED"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {payout.status_display}
                        </Badge>
                      </div>
                      <div className="payout-row-body">
                        <DataRow label={copy.amount}>
                          <Money rial={payout.amount_rial} showToman />
                        </DataRow>
                        <DataRow label={copy.commission}>
                          <Money rial={payout.commission_rial} showToman />
                        </DataRow>
                        <DataRow label={copy.order}>
                          <Link to={`/account/orders/${payout.order_id}`} className="text-link">
                            <span className="mono small">{payout.order_id.slice(0, 8)}…</span>
                          </Link>
                        </DataRow>
                        <DataRow label={copy.ibanMasked}>
                          <span dir="ltr">{payout.iban_masked_snapshot}</span>
                        </DataRow>
                        <DataRow label={copy.created}>
                          {formatDateTime(payout.created_at, locale)}
                        </DataRow>
                        {payout.paid_at && (
                          <DataRow label={copy.paidAt}>
                            {formatDateTime(payout.paid_at, locale)}
                          </DataRow>
                        )}
                      </div>
                      {payout.failure_reason && (
                        <InlineNote tone="danger" title={copy.failure}>
                          {payout.failure_reason}
                        </InlineNote>
                      )}
                      {payout.hold_reason && (
                        <InlineNote tone="warn" title={copy.hold}>
                          {payout.hold_reason}
                        </InlineNote>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}

      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title={copy.addBank}
        footer={
          <>
            <Button variant="ghost" onClick={() => setShowForm(false)}>
              {t("action.cancel")}
            </Button>
            <Button loading={busy} onClick={() => void submit()}>
              {busy ? copy.submitting : copy.submit}
            </Button>
          </>
        }
      >
        <div className="stack-form">
          <TextField
            label={copy.iban}
            value={iban}
            dir="ltr"
            onChange={(event) => setIban(event.target.value)}
            hint={copy.formHint}
            error={fieldError(error, "iban")}
            required
          />
          <TextField
            label={copy.holder}
            value={holder}
            onChange={(event) => setHolder(event.target.value)}
            error={fieldError(error, "account_holder_name")}
            required
          />
          <TextField
            label={copy.bank}
            value={bankName}
            onChange={(event) => setBankName(event.target.value)}
            error={fieldError(error, "bank_name")}
            required
          />
          {error && !error.details && <InlineNote tone="danger">{error.message}</InlineNote>}
        </div>
      </Modal>
    </SellerShell>
  );
}

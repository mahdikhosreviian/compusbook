import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { catalogApi, listingsApi, ordersApi } from "../api/endpoints";
import type {
  BookEdition,
  Listing,
  ListingCondition,
  ListingImage,
  ListingStatus,
  Order,
} from "../api/types";
import { useApiResource } from "../hooks/useApiResource";
import { useDebounced, usePageMeta } from "../hooks/useUtilities";
import { useI18n } from "../i18n/I18nContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { BookCover } from "../components/catalog/BookCover";
import { conditionKey } from "../components/catalog/Cards";
import {
  Badge,
  PriceDisplay,
  type BadgeTone,
} from "../components/ui/Badge";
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
import { orderStatusKey, orderStatusTone } from "../lib/orderStatus";
import {
  IconBook,
  IconCamera,
  IconCheck,
  IconClose,
  IconPackage,
  IconPlus,
  IconShield,
  IconUpload,
  IconWallet,
} from "../components/Icons";

const CONDITIONS: ListingCondition[] = ["NEW", "LIKE_NEW", "GOOD", "FAIR", "POOR"];
const MAX_PHOTOS = 5;
const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const STEPS = [
  "seller.stepBook",
  "seller.stepCondition",
  "seller.stepPrice",
  "seller.stepPhotos",
  "seller.stepPreview",
];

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

function primaryImage(listing: Listing): string | null {
  return (
    listing.images.find((entry) => entry.is_primary)?.image ??
    listing.images[0]?.image ??
    null
  );
}

function tomanToRial(value: string): number {
  const digits = value.replace(/[^\d]/g, "");
  if (!digits) return 0;
  return Number(digits) * 10;
}

function rialToToman(value: number): string {
  return String(Math.round(value / 10));
}

export default function SellPage() {
  const { t, formatNumber, formatDate } = useI18n();
  const { user, isAuthenticated, isVerified } = useAuth();
  const { showToast } = useToast();
  usePageMeta(t("seller.title"), t("seller.subtitle"));

  const [view, setView] = useState<"list" | "new">("list");
  const [step, setStep] = useState(0);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search, 320);
  const [edition, setEdition] = useState<BookEdition | null>(null);
  const [condition, setCondition] = useState<ListingCondition>("GOOD");
  const [price, setPrice] = useState("");
  const [description, setDescription] = useState("");
  const [defects, setDefects] = useState("");
  const [draft, setDraft] = useState<Listing | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [wizardError, setWizardError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [editing, setEditing] = useState<Listing | null>(null);
  const [editCondition, setEditCondition] = useState<ListingCondition>("GOOD");
  const [editPrice, setEditPrice] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editDefects, setEditDefects] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  const listingsResource = useApiResource(
    () => listingsApi.listMine({ page_size: 100 }),
    [user?.id],
    Boolean(user),
  );
  const ordersResource = useApiResource(
    () => ordersApi.list({ page_size: 100 }),
    [user?.id],
    Boolean(user),
  );

  const editionsResource = useApiResource(
    () =>
      catalogApi.editions({
        search: debouncedSearch.trim(),
        page_size: 20,
        ordering: "print_year",
      }),
    [debouncedSearch],
    view === "new" && step === 0 && debouncedSearch.trim().length >= 2,
  );

  const myListings = useMemo(() => {
    if (!user) return [];
    return (listingsResource.data?.results ?? []).filter(
      (listing) => listing.seller.id === user.id,
    );
  }, [listingsResource.data, user]);

  const myOrders = useMemo(() => {
    if (!user) return [];
    return (ordersResource.data?.results ?? []).filter(
      (order) => order.seller?.id === user.id,
    );
  }, [ordersResource.data, user]);

  const stats = useMemo(
    () => ({
      active: myListings.filter((listing) => listing.status === "ACTIVE").length,
      draft: myListings.filter((listing) => listing.status === "DRAFT").length,
      sold: myListings.filter((listing) => listing.status === "SOLD").length,
      orders: myOrders.length,
    }),
    [myListings, myOrders.length],
  );

  useEffect(() => {
    if (!isAuthenticated) {
      setView("list");
    }
  }, [isAuthenticated]);

  const resetWizard = () => {
    setStep(0);
    setSearch("");
    setEdition(null);
    setCondition("GOOD");
    setPrice("");
    setDescription("");
    setDefects("");
    setDraft(null);
    setWizardError(null);
    setView("list");
    listingsResource.reload();
  };

  const startWizard = () => {
    resetWizard();
    setView("new");
  };

  const validatePhoto = (file: File): string | null => {
    if (!PHOTO_TYPES.includes(file.type)) return t("seller.photoType");
    if (file.size > MAX_PHOTO_BYTES) return t("seller.photoTooLarge");
    return null;
  };

  const createDraft = async () => {
    setWizardError(null);
    if (!edition) {
      setWizardError(t("seller.selectEdition"));
      setStep(0);
      return;
    }
    const priceRial = tomanToRial(price);
    if (!Number.isFinite(priceRial) || priceRial < 1) {
      setWizardError(t("error.validation"));
      return;
    }
    if (priceRial > 10 ** 13) {
      setWizardError(t("error.validation"));
      return;
    }
    setSaving(true);
    try {
      const created = await listingsApi.create({
        book_edition: edition.id,
        condition,
        description: description.trim(),
        defects_description: defects.trim(),
        price_rial: priceRial,
      });
      setDraft(created);
      setStep(3);
      showToast({ message: t("seller.draftSaved"), type: "success" });
      listingsResource.reload();
    } catch (error) {
      setWizardError(errorText(error, t));
    } finally {
      setSaving(false);
    }
  };

  const uploadPhoto = async (listingId: number, file: File, count: number) => {
    if (count >= MAX_PHOTOS) {
      showToast({ message: t("seller.maxPhotos"), type: "warning" });
      return;
    }
    const invalid = validatePhoto(file);
    if (invalid) {
      showToast({ message: invalid, type: "error" });
      return;
    }
    setUploading(true);
    try {
      const uploaded = await listingsApi.uploadImage(listingId, file, {
        isPrimary: count === 0,
        sortOrder: count,
      });
      const nextImage: ListingImage = {
        id: uploaded.id,
        image: uploaded.image,
        is_primary: uploaded.is_primary,
        sort_order: count,
        created_at: new Date().toISOString(),
      };
      const withImage = (listing: Listing): Listing => ({
        ...listing,
        images: [...listing.images, nextImage].sort(
          (a, b) => a.sort_order - b.sort_order,
        ),
      });
      setDraft((current) =>
        current?.id === listingId ? withImage(current) : current,
      );
      setEditing((current) =>
        current?.id === listingId ? withImage(current) : current,
      );
      listingsResource.reload();
    } catch (error) {
      showToast({ message: errorText(error, t), type: "error" });
    } finally {
      setUploading(false);
    }
  };

  const deletePhoto = async (listingId: number, imageId: number) => {
    if (!window.confirm(t("seller.deleteConfirm"))) return;
    setUploading(true);
    try {
      await listingsApi.deleteImage(listingId, imageId);
      const withoutImage = (listing: Listing): Listing => ({
        ...listing,
        images: listing.images.filter((image) => image.id !== imageId),
      });
      setDraft((current) =>
        current?.id === listingId ? withoutImage(current) : current,
      );
      setEditing((current) =>
        current?.id === listingId ? withoutImage(current) : current,
      );
      listingsResource.reload();
    } catch (error) {
      showToast({ message: errorText(error, t), type: "error" });
    } finally {
      setUploading(false);
    }
  };

  const publish = async (listing: Listing) => {
    if (!isVerified) {
      showToast({ message: t("seller.gateTitle"), type: "warning" });
      return;
    }
    if (listing.images.length === 0) {
      showToast({ message: t("seller.publishNeedsPhoto"), type: "warning" });
      if (view === "new") {
        setStep(3);
      } else {
        openEdit(listing);
      }
      return;
    }
    setBusyId(listing.id);
    setPublishing(true);
    setWizardError(null);
    try {
      await listingsApi.publish(listing.id);
      showToast({ message: t("seller.published"), type: "success" });
      if (draft?.id === listing.id) {
        resetWizard();
      } else {
        listingsResource.reload();
      }
    } catch (error) {
      const message = errorText(error, t);
      if (view === "new") setWizardError(message);
      showToast({ message, type: "error" });
    } finally {
      setBusyId(null);
      setPublishing(false);
    }
  };

  const unpublish = async (listing: Listing) => {
    if (!window.confirm(t("seller.unpublishConfirm"))) return;
    setBusyId(listing.id);
    try {
      await listingsApi.markUnavailable(listing.id);
      showToast({ message: t("seller.statusChanged"), type: "success" });
      listingsResource.reload();
    } catch (error) {
      showToast({ message: errorText(error, t), type: "error" });
    } finally {
      setBusyId(null);
    }
  };

  function openEdit(listing: Listing) {
    setEditing(listing);
    setEditCondition(listing.condition);
    setEditPrice(rialToToman(listing.price_rial));
    setEditDescription(listing.description);
    setEditDefects(listing.defects_description);
    setEditError(null);
  }

  const saveEdit = async () => {
    if (!editing) return;
    setEditError(null);
    const priceRial = tomanToRial(editPrice);
    if (!Number.isFinite(priceRial) || priceRial < 1) {
      setEditError(t("error.validation"));
      return;
    }
    setEditSaving(true);
    try {
      await listingsApi.update(editing.id, {
        condition: editCondition,
        price_rial: priceRial,
        description: editDescription.trim(),
        defects_description: editDefects.trim(),
      });
      showToast({ message: t("seller.editSaved"), type: "success" });
      setEditing(null);
      listingsResource.reload();
    } catch (error) {
      setEditError(errorText(error, t));
    } finally {
      setEditSaving(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="container page">
        <EmptyState
          title={t("seller.loginRequired")}
          text={t("seller.loginHint")}
          icon={<IconWallet size={28} />}
          action={
            <Link className="btn btn--primary btn--md" to="/auth?next=/sell">
              {t("common.login")}
            </Link>
          }
        />
      </div>
    );
  }

  const listingSearchResults = editionsResource.data?.results ?? [];

  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__copy">
          <span className="eyebrow">{t("common.account")}</span>
          <h1>{t("seller.title")}</h1>
          <p>{t("seller.subtitle")}</p>
        </div>
        <div className="page-head__actions">
          {view === "list" ? (
            <Button
              size="sm"
              onClick={startWizard}
              disabled={!isVerified}
              iconStart={<IconPlus size={16} />}
            >
              {t("seller.newListing")}
            </Button>
          ) : (
            <Button variant="ghost" size="sm" onClick={resetWizard}>
              {t("seller.backToList")}
            </Button>
          )}
        </div>
      </div>

      {!isVerified ? (
        <InlineNotice
          tone="warning"
          title={t("seller.gateTitle")}
          action={
            <Link className="btn btn--secondary btn--sm" to="/verification">
              {t("seller.goVerification")}
            </Link>
          }
        >
          {t("seller.gateText")}
        </InlineNotice>
      ) : null}

      <div className="seller-layout mt-2">
        <aside className="stack">
          <div>
            <div className="seller-stats">
              <div className="seller-stat">
                <strong>{listingsResource.loading ? "…" : formatNumber(stats.active)}</strong>
                <span>{t("seller.statsActive")}</span>
              </div>
              <div className="seller-stat">
                <strong>{listingsResource.loading ? "…" : formatNumber(stats.draft)}</strong>
                <span>{t("seller.statsDraft")}</span>
              </div>
              <div className="seller-stat">
                <strong>{listingsResource.loading ? "…" : formatNumber(stats.sold)}</strong>
                <span>{t("seller.statsSold")}</span>
              </div>
              <div className="seller-stat">
                <strong>{ordersResource.loading ? "…" : formatNumber(stats.orders)}</strong>
                <span>{t("seller.statsOrders")}</span>
              </div>
            </div>
            <p className="small muted">{t("seller.overviewHint")}</p>
          </div>

          <section className="account-card">
            <div className="row">
              <IconPackage size={20} />
              <h2 className="mt-0">{t("seller.receivedOrders")}</h2>
            </div>
            <p className="small muted">{t("seller.orderRole")}</p>
            {ordersResource.loading && !ordersResource.data ? <PageLoader /> : null}
            {ordersResource.error ? (
              <ErrorState error={ordersResource.error} onRetry={ordersResource.reload} />
            ) : null}
            {!ordersResource.loading && myOrders.length === 0 ? (
              <p className="small muted">{t("seller.noOrdersHint")}</p>
            ) : null}
            {myOrders.length > 0 ? (
              <div className="seller-list">
                {myOrders.slice(0, 8).map((order) => (
                  <OrderMiniRow key={order.id} order={order} />
                ))}
              </div>
            ) : null}
            {myOrders.length > 0 ? (
              <Link className="link-arrow mt-1" to="/orders?role=selling">
                {t("common.viewAll")}
              </Link>
            ) : null}
          </section>

          <section className="account-card">
            <div className="row">
              <IconShield size={20} />
              <h2 className="mt-0">{t("verification.title")}</h2>
            </div>
            <p className="small muted">{t("verification.whyText")}</p>
            <Link className="btn btn--ghost btn--sm" to="/verification">
              {t("verification.title")}
            </Link>
          </section>
        </aside>

        <div>
          {view === "list" ? (
            <>
              <div className="shelf__head">
                <div>
                  <h2>{t("seller.listings")}</h2>
                  <p>{t("seller.overviewHint")}</p>
                </div>
                <Badge tone="ice">{formatNumber(myListings.length)}</Badge>
              </div>

              {listingsResource.loading && !listingsResource.data ? <PageLoader /> : null}
              {listingsResource.error ? (
                <ErrorState
                  error={listingsResource.error}
                  onRetry={listingsResource.reload}
                  title={t("seller.loadError")}
                />
              ) : null}

              {!listingsResource.loading &&
              !listingsResource.error &&
              myListings.length === 0 ? (
                <EmptyState
                  title={t("seller.noListings")}
                  text={t("seller.noListingsHint")}
                  icon={<IconBook size={28} />}
                  action={
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={startWizard}
                      disabled={!isVerified}
                    >
                      {t("seller.newListing")}
                    </Button>
                  }
                />
              ) : null}

              {myListings.length > 0 ? (
                <div className="seller-list">
                  {myListings.map((listing) => {
                    const image = primaryImage(listing);
                    const canEdit =
                      listing.status === "DRAFT" ||
                      listing.status === "ACTIVE" ||
                      listing.status === "UNAVAILABLE";
                    const canPublish =
                      listing.status === "DRAFT" || listing.status === "UNAVAILABLE";
                    return (
                      <article className="seller-listing" key={listing.id}>
                        <Link
                          to={`/listings/${listing.id}`}
                          className="seller-listing__cover"
                          aria-label={listing.book_title}
                        >
                          {image ? (
                            <img
                              src={image}
                              alt={listing.book_title}
                              style={{ width: "100%", borderRadius: 4 }}
                            />
                          ) : (
                            <BookCover
                              title={listing.book_title}
                              author={listing.author}
                            />
                          )}
                        </Link>
                        <div className="seller-listing__body">
                          <h3 className="seller-listing__title">
                            <Link to={`/listings/${listing.id}`}>
                              {listing.book_title}
                            </Link>
                          </h3>
                          <p className="seller-listing__meta">
                            {listing.author} · {t(conditionKey(listing.condition))} ·{" "}
                            {formatDate(listing.created_at)}
                          </p>
                          <p className="seller-listing__meta">
                            {listing.images.length > 0
                              ? t("seller.photoCount", {
                                  count: formatNumber(listing.images.length),
                                })
                              : t("seller.noPhotos")}
                          </p>
                        </div>
                        <div className="seller-listing__side">
                          <Badge tone={listingStatusTone(listing.status)} dot>
                            {t(listingStatusKey(listing.status))}
                          </Badge>
                          <PriceDisplay rial={listing.price_rial} size="sm" />
                          {canEdit ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEdit(listing)}
                            >
                              {t("seller.manage")}
                            </Button>
                          ) : (
                            <Link
                              className="btn btn--ghost btn--sm"
                              to={`/listings/${listing.id}`}
                            >
                              {t("seller.view")}
                            </Link>
                          )}
                          {canPublish ? (
                            <Button
                              size="sm"
                              variant="emerald"
                              loading={busyId === listing.id}
                              disabled={!isVerified}
                              onClick={() => void publish(listing)}
                            >
                              {t("seller.publish")}
                            </Button>
                          ) : null}
                          {listing.status === "ACTIVE" ? (
                            <Button
                              variant="danger"
                              size="sm"
                              loading={busyId === listing.id}
                              onClick={() => void unpublish(listing)}
                            >
                              {t("seller.unpublish")}
                            </Button>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : null}
            </>
          ) : (
            <div>
              <div className="stepper" aria-label={t("seller.newTitle")}>
                {STEPS.map((key, index) => (
                  <span
                    key={key}
                    className={
                      index === step
                        ? "stepper__item is-active"
                        : index < step
                          ? "stepper__item is-done"
                          : "stepper__item"
                    }
                  >
                    <span className="stepper__num">
                      {index < step ? <IconCheck size={10} /> : index + 1}
                    </span>
                    {t(key)}
                  </span>
                ))}
              </div>

              {wizardError ? (
                <InlineNotice tone="danger" className="mb-2">
                  {wizardError}
                </InlineNotice>
              ) : null}

              {step === 0 ? (
                <section className="form-card">
                  <h2>{t("seller.stepBook")}</h2>
                  <p>{t("seller.newSubtitle")}</p>
                  <TextField
                    label={t("seller.searchEdition")}
                    placeholder={t("seller.searchEditionPlaceholder")}
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    autoFocus
                  />
                  {edition ? (
                    <div className="preview-panel mt-2">
                      <div className="preview-panel__row">
                        <span className="preview-panel__cover">
                          <BookCover
                            title={edition.book_title}
                            author={t("seller.selectedEdition")}
                          />
                        </span>
                        <div>
                          <strong>{edition.book_title}</strong>
                          <p className="small muted">
                            {[edition.publisher, edition.print_year, edition.isbn]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                          <Badge tone="emerald">{t("seller.selectedEdition")}</Badge>
                        </div>
                      </div>
                      <div className="form-actions">
                        <Button variant="ghost" size="sm" onClick={() => setEdition(null)}>
                          {t("common.edit")}
                        </Button>
                        <Button size="sm" onClick={() => setStep(1)}>
                          {t("common.next")}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="edition-picker mt-2">
                      {debouncedSearch.trim().length < 2 ? (
                        <p className="small muted">{t("seller.searchEditionPlaceholder")}</p>
                      ) : null}
                      {editionsResource.loading ? (
                        <p className="small muted">{t("seller.searching")}</p>
                      ) : null}
                      {editionsResource.error ? (
                        <ErrorState
                          error={editionsResource.error}
                          onRetry={editionsResource.reload}
                        />
                      ) : null}
                      {!editionsResource.loading &&
                      debouncedSearch.trim().length >= 2 &&
                      listingSearchResults.length === 0 ? (
                        <div>
                          <p className="small muted">{t("seller.noEditionResults")}</p>
                          <p className="small muted">{t("seller.noEditionHint")}</p>
                          <Link className="btn btn--secondary btn--sm mt-1" to="/requests">
                            {t("support.bookRequest")}
                          </Link>
                        </div>
                      ) : null}
                      {listingSearchResults.map((entry) => (
                        <button
                          type="button"
                          key={entry.id}
                          className="edition-result"
                          onClick={() => setEdition(entry)}
                        >
                          <span className="edition-result__body">
                            <span className="edition-result__title">
                              {entry.book_title}
                            </span>
                            <span className="edition-result__meta">
                              {[entry.publisher, entry.print_year, entry.isbn]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </span>
                          <Badge tone="ice">{t("seller.selectEdition")}</Badge>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              ) : null}

              {step === 1 ? (
                <section className="form-card">
                  <h2>{t("seller.stepCondition")}</h2>
                  <p>{t("seller.conditionHint")}</p>
                  <div className="form-grid">
                    {CONDITIONS.map((value) => (
                      <button
                        type="button"
                        key={value}
                        className={
                          condition === value
                            ? "edition-result is-selected"
                            : "edition-result"
                        }
                        onClick={() => setCondition(value)}
                      >
                        <span className="edition-result__body">
                          <span className="edition-result__title">
                            {t(conditionKey(value))}
                          </span>
                        </span>
                        {condition === value ? <IconCheck size={16} /> : null}
                      </button>
                    ))}
                  </div>
                  <div className="form-actions">
                    <Button variant="ghost" size="sm" onClick={() => setStep(0)}>
                      {t("common.back")}
                    </Button>
                    <Button size="sm" onClick={() => setStep(2)}>
                      {t("common.next")}
                    </Button>
                  </div>
                </section>
              ) : null}

              {step === 2 ? (
                <section className="form-card">
                  <h2>{t("seller.stepPrice")}</h2>
                  <p>{t("seller.priceHint")}</p>
                  <div className="form-grid">
                    <TextField
                      label={t("seller.priceLabel")}
                      inputDir="ltr"
                      inputMode="numeric"
                      value={price}
                      onChange={(event) => setPrice(event.target.value.replace(/[^\d]/g, ""))}
                      hint={t("seller.priceHint")}
                      required
                    />
                    <TextField
                      label={t("common.status")}
                      value={t(conditionKey(condition))}
                      readOnly
                      tabIndex={-1}
                    />
                    <TextArea
                      className="field--full"
                      label={t("seller.descriptionLabel")}
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      rows={4}
                    />
                    <TextArea
                      className="field--full"
                      label={t("seller.defectsLabel")}
                      value={defects}
                      onChange={(event) => setDefects(event.target.value)}
                      hint={t("seller.defectsHint")}
                      rows={3}
                    />
                  </div>
                  <div className="form-actions">
                    <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                      {t("common.back")}
                    </Button>
                    <Button size="sm" loading={saving} onClick={() => void createDraft()}>
                      {t("seller.createDraft")}
                    </Button>
                  </div>
                </section>
              ) : null}

              {step === 3 ? (
                <section className="form-card">
                  <h2>{t("seller.photosTitle")}</h2>
                  <p>{t("seller.photosHint")}</p>
                  <InlineNotice tone="info" className="mb-2">
                    {t("seller.photosStepHint")} {t("seller.photoRules")}
                  </InlineNotice>
                  {!draft ? (
                    <p className="small muted">{t("seller.noPhotos")}</p>
                  ) : (
                    <>
                      <div className="upload-grid">
                        {draft.images.map((image) => (
                          <div className="upload-tile" key={image.id}>
                            <img src={image.image} alt={draft.book_title} />
                            <button
                              type="button"
                              className="upload-tile__remove"
                              aria-label={t("seller.deleteImage")}
                              onClick={() => void deletePhoto(draft.id, image.id)}
                              disabled={uploading}
                            >
                              <IconClose size={13} />
                            </button>
                          </div>
                        ))}
                        {draft.images.length < MAX_PHOTOS ? (
                          <label className="upload-tile">
                            <IconCamera size={22} />
                            <span>{uploading ? t("seller.uploadingPhoto") : t("seller.choosePhotos")}</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              disabled={uploading}
                              onChange={(event) => {
                                const file = event.target.files?.[0];
                                event.target.value = "";
                                if (file) void uploadPhoto(draft.id, file, draft.images.length);
                              }}
                            />
                          </label>
                        ) : null}
                      </div>
                      <p className="small muted mt-1">
                        {draft.images.length > 0
                          ? t("seller.photoCount", {
                              count: formatNumber(draft.images.length),
                            })
                          : t("seller.noPhotos")}
                      </p>
                    </>
                  )}
                  <div className="form-actions">
                    <Button variant="ghost" size="sm" onClick={resetWizard}>
                      {t("seller.backToList")}
                    </Button>
                    <Button size="sm" onClick={() => setStep(4)} disabled={uploading}>
                      {t("common.next")}
                    </Button>
                  </div>
                </section>
              ) : null}

              {step === 4 && draft ? (
                <section className="form-card">
                  <h2>{t("seller.previewTitle")}</h2>
                  <p>{t("seller.previewHint")}</p>
                  <div className="preview-panel">
                    <div className="preview-panel__row">
                      <span className="preview-panel__cover">
                        <BookCover title={draft.book_title} author={draft.author} />
                      </span>
                      <div className="grow">
                        <h3 className="mt-0">{draft.book_title}</h3>
                        <p className="small muted">{draft.author}</p>
                        <div className="row">
                          <Badge tone="ice">{t(conditionKey(draft.condition))}</Badge>
                          <Badge tone={draft.images.length > 0 ? "emerald" : "warning"} dot>
                            {draft.images.length > 0
                              ? t("seller.photoCount", {
                                  count: formatNumber(draft.images.length),
                                })
                              : t("seller.noPhotos")}
                          </Badge>
                        </div>
                        <div className="mt-1">
                          <PriceDisplay rial={draft.price_rial} />
                        </div>
                        {draft.description ? (
                          <p className="small muted mt-1">{draft.description}</p>
                        ) : null}
                        {draft.defects_description ? (
                          <p className="small muted">{draft.defects_description}</p>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  {draft.images.length === 0 ? (
                    <InlineNotice tone="warning" className="mt-2">
                      {t("seller.imageRequired")}
                    </InlineNotice>
                  ) : null}
                  <div className="form-actions">
                    <Button variant="ghost" size="sm" onClick={() => setStep(3)}>
                      {t("common.back")}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={resetWizard}
                    >
                      {t("seller.draftNotice")}
                    </Button>
                    <Button
                      variant="emerald"
                      size="sm"
                      loading={publishing}
                      disabled={draft.images.length === 0 || !isVerified}
                      onClick={() => void publish(draft)}
                    >
                      {t("seller.publish")}
                    </Button>
                  </div>
                </section>
              ) : null}

              {step === 4 && !draft ? (
                <InlineNotice tone="warning">{t("seller.draftNotice")}</InlineNotice>
              ) : null}
            </div>
          )}
        </div>
      </div>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={t("seller.editTitle")}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              {t("common.close")}
            </Button>
            <Button loading={editSaving} onClick={() => void saveEdit()}>
              {t("common.save")}
            </Button>
          </>
        }
      >
        {editing ? (
          <div className="stack">
            <div className="preview-panel">
              <div className="preview-panel__row">
                <span className="preview-panel__cover">
                  <BookCover title={editing.book_title} author={editing.author} />
                </span>
                <div className="grow">
                  <strong>{editing.book_title}</strong>
                  <p className="small muted">{editing.author}</p>
                  <Badge tone={listingStatusTone(editing.status)}>
                    {t(listingStatusKey(editing.status))}
                  </Badge>
                  <p className="small muted mt-1">{t("seller.editPhotos")}</p>
                  <div className="upload-grid">
                    {editing.images.map((image) => (
                      <div className="upload-tile" key={image.id}>
                        <img src={image.image} alt={editing.book_title} />
                        <button
                          type="button"
                          className="upload-tile__remove"
                          aria-label={t("seller.deleteImage")}
                          disabled={uploading}
                          onClick={() => void deletePhoto(editing.id, image.id)}
                        >
                          <IconClose size={13} />
                        </button>
                      </div>
                    ))}
                    {editing.images.length < MAX_PHOTOS ? (
                      <label className="upload-tile">
                        <IconUpload size={20} />
                        <span>{uploading ? t("seller.uploadingPhoto") : t("seller.uploadImage")}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          disabled={uploading}
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            if (file) void uploadPhoto(editing.id, file, editing.images.length);
                          }}
                        />
                      </label>
                    ) : null}
                  </div>
                  <p className="small muted">{t("seller.photoRules")}</p>
                </div>
              </div>
            </div>

            <div className="form-grid">
              <SelectField
                label={t("listing.condition")}
                value={editCondition}
                onChange={(event) =>
                  setEditCondition(event.target.value as ListingCondition)
                }
              >
                {CONDITIONS.map((value) => (
                  <option key={value} value={value}>
                    {t(conditionKey(value))}
                  </option>
                ))}
              </SelectField>
              <TextField
                label={t("seller.priceLabel")}
                inputDir="ltr"
                inputMode="numeric"
                value={editPrice}
                onChange={(event) =>
                  setEditPrice(event.target.value.replace(/[^\d]/g, ""))
                }
              />
              <TextArea
                className="field--full"
                label={t("seller.descriptionLabel")}
                value={editDescription}
                onChange={(event) => setEditDescription(event.target.value)}
                rows={3}
              />
              <TextArea
                className="field--full"
                label={t("seller.defectsLabel")}
                value={editDefects}
                onChange={(event) => setEditDefects(event.target.value)}
                rows={2}
              />
            </div>
            {editError ? <InlineNotice tone="danger">{editError}</InlineNotice> : null}
            {editing.status === "DRAFT" ? (
              <InlineNotice tone="info">{t("seller.draftNotice")}</InlineNotice>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function OrderMiniRow({ order }: { order: Order }) {
  const { t, formatDate } = useI18n();
  return (
    <Link className="seller-listing" to={`/orders/${order.id}`}>
      <span className="seller-listing__cover" aria-hidden="true">
        <span className="flow-step__num">
          <IconPackage size={13} />
        </span>
      </span>
      <span className="seller-listing__body">
        <span className="seller-listing__title">{order.item.title_snapshot}</span>
        <span className="seller-listing__meta">
          {t("seller.orderBuyer")}: {order.buyer.display_name} ·{" "}
          {formatDate(order.created_at)}
        </span>
      </span>
      <span className="seller-listing__side">
        <Badge tone={orderStatusTone(order.status)}>{t(orderStatusKey(order.status))}</Badge>
        <PriceDisplay rial={order.total_amount_rial} size="sm" />
      </span>
    </Link>
  );
}

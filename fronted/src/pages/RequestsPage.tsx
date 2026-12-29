import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { sourcingApi } from "../api/endpoints";
import type { BookRequest, SourcingOffer } from "../api/types";
import { useApiResource } from "../hooks/useApiResource";
import { useCountdown, usePageMeta } from "../hooks/useUtilities";
import { useI18n } from "../i18n/I18nContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Badge, PriceDisplay } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { TextArea, TextField } from "../components/ui/Field";
import { Modal } from "../components/ui/Modal";
import {
  EmptyState,
  ErrorState,
  InlineNotice,
  PageLoader,
} from "../components/ui/States";
import { errorText } from "../lib/errors";
import {
  IconBook,
  IconCheck,
  IconClock,
  IconPackage,
  IconSparkles,
} from "../components/Icons";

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

function requestStatusTone(status: BookRequest["status"]) {
  switch (status) {
    case "OPEN":
      return "ice" as const;
    case "QUOTED":
      return "warning" as const;
    case "ACCEPTED":
      return "success" as const;
    case "FULFILLED":
      return "emerald" as const;
    case "CANCELLED":
    case "EXPIRED":
      return "muted" as const;
  }
}

function OfferRow({
  offer,
  request,
  accepting,
  onAccept,
}: {
  offer: SourcingOffer;
  request: BookRequest;
  accepting: boolean;
  onAccept: () => void;
}) {
  const { t, formatDateTime } = useI18n();
  const countdown = useCountdown(offer.expires_at);
  const canAccept =
    (request.status === "OPEN" || request.status === "QUOTED") &&
    offer.status === "ACTIVE" &&
    !countdown.expired &&
    offer.quantity_available > 0;

  return (
    <div className="offer-row">
      <span className="flow-step__num" aria-hidden="true">
        <IconSparkles size={12} />
      </span>
      <span className="offer-row__body">
        <span className="offer-row__title">{t("requests.offerPrice")}</span>
        <span className="offer-row__meta">
          {t("requests.offerExpires", { date: formatDateTime(offer.expires_at) })}
          {offer.notes ? ` · ${offer.notes}` : ""}
        </span>
      </span>
      <PriceDisplay rial={offer.sale_price_rial} size="sm" />
      <Badge tone={offer.status === "ACTIVE" ? "emerald" : "muted"}>
        {offer.status}
      </Badge>
      {canAccept ? (
        <Button size="sm" loading={accepting} onClick={onAccept}>
          {accepting ? t("requests.accepting") : t("requests.accept")}
        </Button>
      ) : null}
    </div>
  );
}

export default function RequestsPage() {
  const { t, formatDate, formatToman } = useI18n();
  const { user, isVerified } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  usePageMeta(t("requests.title"), t("requests.subtitle"));

  const requestsResource = useApiResource(
    async () => {
      const data = await sourcingApi.requests({ page: 1, page_size: 50 });
      return data;
    },
    [],
    Boolean(user),
  );
  const offersResource = useApiResource(
    async () => {
      const data = await sourcingApi.offers({ page: 1, page_size: 50 });
      return data;
    },
    [],
    Boolean(user),
  );

  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [isbn, setIsbn] = useState("");
  const [editionNotes, setEditionNotes] = useState("");
  const [maxBudget, setMaxBudget] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [acceptingId, setAcceptingId] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<BookRequest | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const offersByRequest = useMemo(() => {
    const map = new Map<number, SourcingOffer[]>();
    for (const offer of offersResource.data?.results ?? []) {
      const list = map.get(offer.book_request) ?? [];
      list.push(offer);
      map.set(offer.book_request, list);
    }
    return map;
  }, [offersResource.data]);

  useEffect(() => {
    if (!user) {
      setTitle("");
    }
  }, [user]);

  const createRequest = async () => {
    setCreateError(null);
    if (!title.trim()) {
      setCreateError(t("error.fieldRequired"));
      return;
    }
    const budget = maxBudget.trim() ? Number(maxBudget.replace(/[^\d]/g, "")) : 0;
    if (maxBudget.trim() && (!Number.isFinite(budget) || budget <= 0)) {
      setCreateError(t("error.validation"));
      return;
    }
    setCreating(true);
    try {
      await sourcingApi.createRequest({
        title: title.trim(),
        author: author.trim(),
        isbn: isbn.trim(),
        edition_notes: editionNotes.trim(),
        max_budget_rial: budget > 0 ? budget * 10 : null,
      });
      setTitle("");
      setAuthor("");
      setIsbn("");
      setEditionNotes("");
      setMaxBudget("");
      showToast({ message: t("requests.created"), type: "success" });
      requestsResource.reload();
    } catch (error) {
      setCreateError(errorText(error, t));
    } finally {
      setCreating(false);
    }
  };

  const acceptOffer = async (offer: SourcingOffer) => {
    setActionError(null);
    setAcceptingId(offer.id);
    try {
      const result = await sourcingApi.acceptOffer(offer.id);
      showToast({ message: t("requests.accepted"), type: "success" });
      navigate(`/orders/${result.order_id}`);
    } catch (error) {
      setActionError(errorText(error, t));
      requestsResource.reload();
      offersResource.reload();
    } finally {
      setAcceptingId(null);
    }
  };

  const submitCancel = async () => {
    if (!cancelTarget) return;
    setCancelBusy(true);
    setCancelError(null);
    try {
      await sourcingApi.cancelRequest(cancelTarget.id, cancelReason.trim());
      setCancelTarget(null);
      setCancelReason("");
      showToast({ message: t("requests.statusCancelled"), type: "success" });
      requestsResource.reload();
      offersResource.reload();
    } catch (error) {
      setCancelError(errorText(error, t));
    } finally {
      setCancelBusy(false);
    }
  };

  const requests = requestsResource.data?.results ?? [];

  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__copy">
          <span className="eyebrow">{t("requests.title")}</span>
          <h1>{t("requests.title")}</h1>
          <p>{t("requests.subtitle")}</p>
        </div>
        <div className="page-head__actions">
          <Link className="btn btn--ghost btn--sm" to="/orders">
            {t("common.orders")}
          </Link>
        </div>
      </div>

      {!isVerified ? (
        <InlineNotice
          tone="warning"
          title={t("error.studentNotVerified")}
          action={
            <Link className="btn btn--secondary btn--sm" to="/verification">
              {t("verification.title")}
            </Link>
          }
        >
          {t("verification.requiredForSelling")}
        </InlineNotice>
      ) : null}

      {actionError ? (
        <InlineNotice tone="danger" className="mt-2">
          {actionError}
        </InlineNotice>
      ) : null}

      <div className="request-layout mt-2">
        <div>
          {requestsResource.loading && !requestsResource.data ? <PageLoader /> : null}
          {requestsResource.error ? (
            <ErrorState error={requestsResource.error} onRetry={requestsResource.reload} />
          ) : null}

          {!requestsResource.loading && !requestsResource.error && requests.length === 0 ? (
            <EmptyState
              title={t("requests.empty")}
              text={t("requests.emptyHint")}
              icon={<IconBook size={28} />}
              action={
                <Link className="btn btn--primary btn--sm" to="/search">
                  {t("common.search")}
                </Link>
              }
            />
          ) : null}

          {requests.length > 0 ? (
            <div className="request-list">
              {requests.map((request) => {
                const offers = offersByRequest.get(request.id) ?? [];
                const canCancel =
                  request.status === "OPEN" || request.status === "QUOTED";
                return (
                  <article className="request-card" key={request.id}>
                    <div className="request-card__head">
                      <div>
                        <h2 className="request-card__title">{request.title}</h2>
                        <p className="request-card__meta">
                          {request.author || t("common.notAvailable")}
                          {request.isbn ? ` · ISBN ${request.isbn}` : ""}
                          {" · "}
                          {t("requests.createdAt", { date: formatDate(request.created_at) })}
                        </p>
                      </div>
                      <Badge tone={requestStatusTone(request.status)} dot>
                        {t(requestStatusKey(request.status))}
                      </Badge>
                    </div>

                    <div className="info-list mt-2">
                      <div className="info-list__row">
                        <dt>{t("requests.maxBudget")}</dt>
                        <dd>
                          {request.max_budget_rial
                            ? formatToman(request.max_budget_rial)
                            : t("requests.none")}
                        </dd>
                      </div>
                      <div className="info-list__row">
                        <dt>{t("requests.trackingLabel")}</dt>
                        <dd className="is-mono">#{request.id}</dd>
                      </div>
                      {request.edition_notes ? (
                        <div className="info-list__row">
                          <dt>{t("requests.editionNotes")}</dt>
                          <dd>{request.edition_notes}</dd>
                        </div>
                      ) : null}
                      {request.admin_note ? (
                        <div className="info-list__row">
                          <dt>{t("requests.adminNote")}</dt>
                          <dd>{request.admin_note}</dd>
                        </div>
                      ) : null}
                    </div>

                    <div className="request-card__body">
                      <strong className="offer-row__title">{t("requests.offers")}</strong>
                      {offers.length > 0 ? (
                        offers.map((offer) => (
                          <OfferRow
                            key={offer.id}
                            offer={offer}
                            request={request}
                            accepting={acceptingId === offer.id}
                            onAccept={() => void acceptOffer(offer)}
                          />
                        ))
                      ) : (
                        <p className="small muted">{t("requests.offersEmpty")}</p>
                      )}
                    </div>

                    {canCancel ? (
                      <div className="form-actions">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setCancelError(null);
                            setCancelReason("");
                            setCancelTarget(request);
                          }}
                        >
                          {t("requests.cancel")}
                        </Button>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : null}
        </div>

        <aside className="stack">
          <section className="request-form-card">
            <h2>{t("requests.createTitle")}</h2>
            <p>{t("requests.createHint")}</p>
            <form
              className="stack"
              onSubmit={(event) => {
                event.preventDefault();
                void createRequest();
              }}
            >
              <TextField
                label={t("requests.bookTitle")}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                required
              />
              <TextField
                label={`${t("requests.author")} (${t("common.optional")})`}
                value={author}
                onChange={(event) => setAuthor(event.target.value)}
              />
              <TextField
                label={`${t("requests.isbn")} (${t("common.optional")})`}
                inputDir="ltr"
                value={isbn}
                onChange={(event) => setIsbn(event.target.value)}
              />
              <TextField
                label={`${t("requests.editionNotes")} (${t("common.optional")})`}
                value={editionNotes}
                onChange={(event) => setEditionNotes(event.target.value)}
              />
              <TextField
                label={t("requests.maxBudget")}
                inputDir="ltr"
                inputMode="numeric"
                value={maxBudget}
                onChange={(event) => setMaxBudget(event.target.value)}
                hint={t("common.optional")}
              />
              {createError ? <InlineNotice tone="danger">{createError}</InlineNotice> : null}
              <Button type="submit" loading={creating} iconStart={<IconPackage size={16} />}>
                {creating ? t("requests.submitting") : t("requests.submit")}
              </Button>
            </form>
          </section>

          <section className="account-card">
            <h2>{t("requests.flowTitle")}</h2>
            <ol className="flow-steps">
              {[
                "requests.flow1",
                "requests.flow2",
                "requests.flow3",
                "requests.flow4",
                "requests.flow5",
                "requests.flow6",
              ].map((key, index) => (
                <li className="flow-step" key={key}>
                  <span className="flow-step__num">{index + 1}</span>
                  <span>{t(key)}</span>
                  {index === 0 ? <IconCheck size={14} /> : <IconClock size={14} />}
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>

      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={t("requests.cancelTitle")}
        description={t("requests.createHint")}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCancelTarget(null)}>
              {t("common.close")}
            </Button>
            <Button variant="danger" loading={cancelBusy} onClick={() => void submitCancel()}>
              {t("requests.cancel")}
            </Button>
          </>
        }
      >
        <TextArea
          label={t("requests.cancelReason")}
          hint={t("common.optional")}
          value={cancelReason}
          onChange={(event) => setCancelReason(event.target.value)}
        />
        {cancelError ? (
          <InlineNotice tone="danger" className="mt-2">
            {cancelError}
          </InlineNotice>
        ) : null}
      </Modal>
    </div>
  );
}

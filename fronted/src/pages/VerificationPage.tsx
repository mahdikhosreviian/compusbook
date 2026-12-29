import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { authApi } from "../api/endpoints";
import type { StudentVerificationStatus } from "../api/types";
import { useApiResource } from "../hooks/useApiResource";
import { usePageMeta } from "../hooks/useUtilities";
import { useI18n } from "../i18n/I18nContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { TextArea } from "../components/ui/Field";
import { ErrorState, InlineNotice, PageLoader } from "../components/ui/States";
import { errorText } from "../lib/errors";
import type { VerificationRequest } from "../api/types";
import {
  IconAlert,
  IconBook,
  IconCheck,
  IconClock,
  IconShield,
  IconWallet,
} from "../components/Icons";

function statusKey(status: StudentVerificationStatus | null): string {
  switch (status) {
    case "VERIFIED":
      return "verification.verified";
    case "PENDING":
      return "verification.pending";
    case "REJECTED":
      return "verification.rejected";
    case "SUSPENDED":
      return "verification.suspended";
    default:
      return "verification.unverified";
  }
}

function statusTone(status: StudentVerificationStatus | null) {
  switch (status) {
    case "VERIFIED":
      return "success" as const;
    case "PENDING":
      return "warning" as const;
    case "REJECTED":
      return "danger" as const;
    case "SUSPENDED":
      return "danger" as const;
    default:
      return "muted" as const;
  }
}

const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png"];

export default function VerificationPage() {
  const { t, formatDate, formatNumber } = useI18n();
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();
  usePageMeta(t("verification.title"), t("verification.subtitle"));

  const resource = useApiResource(
    () => authApi.verificationStatus(),
    [],
    Boolean(user),
  );

  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const status = resource.data?.verification_status ?? user?.profile_status ?? "UNVERIFIED";
  const latest: VerificationRequest | null = resource.data?.latest_request ?? null;
  const canSubmit = status === "UNVERIFIED" || status === "REJECTED";

  const statusClasses = useMemo(() => {
    if (status === "VERIFIED") return "verify-status verify-status--verified";
    if (status === "PENDING") return "verify-status verify-status--pending";
    if (status === "REJECTED" || status === "SUSPENDED") {
      return "verify-status verify-status--rejected";
    }
    return "verify-status";
  }, [status]);

  const submit = async () => {
    setError(null);
    if (!file) {
      setError(t("verification.chooseFile"));
      return;
    }
    if (!ALLOWED_TYPES.includes(file.type)) {
      setError(t("verification.fileType"));
      return;
    }
    if (file.size > MAX_DOCUMENT_BYTES) {
      setError(t("verification.fileTooLarge"));
      return;
    }
    setBusy(true);
    try {
      await authApi.submitVerification(file, note.trim());
      setFile(null);
      setNote("");
      showToast({ message: t("verification.submitted"), type: "success" });
      resource.reload();
      await refreshUser();
    } catch (caught) {
      setError(errorText(caught, t));
    } finally {
      setBusy(false);
    }
  };

  if (!user) return <div className="container page"><PageLoader /></div>;

  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__copy">
          <span className="eyebrow">{t("common.account")}</span>
          <h1>{t("verification.title")}</h1>
          <p>{t("verification.subtitle")}</p>
        </div>
        <div className="page-head__actions">
          <Link className="btn btn--secondary btn--sm" to="/sell">
            <IconWallet size={15} /> {t("seller.title")}
          </Link>
          <Link className="btn btn--ghost btn--sm" to="/account">
            {t("account.profile")}
          </Link>
        </div>
      </div>

      {resource.loading && !resource.data ? <PageLoader /> : null}
      {resource.error ? (
        <ErrorState
          error={resource.error}
          onRetry={resource.reload}
          title={t("verification.unavailableError")}
        />
      ) : null}

      <div className="verify-layout">
        <div className="stack">
          <section className={statusClasses}>
            <span className="verify-status__icon" aria-hidden="true">
              {status === "VERIFIED" ? (
                <IconCheck size={24} />
              ) : status === "PENDING" ? (
                <IconClock size={24} />
              ) : status === "REJECTED" || status === "SUSPENDED" ? (
                <IconAlert size={24} />
              ) : (
                <IconShield size={24} />
              )}
            </span>
            <div>
              <h2>
                {t("verification.current")}: {t(statusKey(status))}
              </h2>
              <p>
                {status === "VERIFIED"
                  ? latest?.reviewed_at
                    ? t("account.verifiedAt", { date: formatDate(latest.reviewed_at) })
                    : t("verification.verified")
                  : status === "PENDING"
                    ? t("verification.pendingHint")
                    : status === "REJECTED"
                      ? latest?.admin_note || t("verification.rejected")
                      : status === "SUSPENDED"
                        ? t("verification.suspended")
                        : t("verification.whyText")}
              </p>
            </div>
            <Badge tone={statusTone(status)}>{t(statusKey(status))}</Badge>
          </section>

          {latest ? (
            <section className="account-card">
              <h2>{t("verification.latest")}</h2>
              <div className="info-list">
                <div className="info-list__row">
                  <dt>{t("common.status")}</dt>
                  <dd>
                    <Badge
                      tone={
                        latest.status === "APPROVED"
                          ? "success"
                          : latest.status === "REJECTED"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {latest.status_display}
                    </Badge>
                  </dd>
                </div>
                <div className="info-list__row">
                  <dt>{t("common.date")}</dt>
                  <dd>{formatDate(latest.submitted_at)}</dd>
                </div>
                {latest.reviewed_at ? (
                  <div className="info-list__row">
                    <dt>{t("common.status")}</dt>
                    <dd>{formatDate(latest.reviewed_at)}</dd>
                  </div>
                ) : null}
                {latest.note ? (
                  <div className="info-list__row">
                    <dt>{t("verification.note")}</dt>
                    <dd>{latest.note}</dd>
                  </div>
                ) : null}
                {latest.admin_note ? (
                  <div className="info-list__row">
                    <dt>{t("verification.adminNote")}</dt>
                    <dd>{latest.admin_note}</dd>
                  </div>
                ) : null}
              </div>
              {latest.document ? (
                <div className="history-item mt-2">
                  <span className="verify-status__icon" style={{ width: 36, height: 36 }}>
                    <IconBook size={18} />
                  </span>
                  <span className="history-item__body">
                    <span className="history-item__title">{latest.document.original_name}</span>
                    <span className="history-item__meta">
                      {formatNumber(Math.max(1, Math.round(latest.document.size / 1024)))} KB ·{" "}
                      {formatDate(latest.document.created_at)}
                    </span>
                  </span>
                </div>
              ) : null}
              <InlineNotice tone="info" className="mt-2" icon={<IconShield size={18} />}>
                {t("verification.documentPrivate")}
              </InlineNotice>
            </section>
          ) : null}

          <section className="account-card">
            <h2>{t("verification.submit")}</h2>
            <p>{t("verification.whyText")}</p>

            {canSubmit ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void submit();
                }}
              >
                <label className="field">
                  <span className="field__label">
                    {t("verification.document")}
                    <span className="field__required" aria-hidden="true">*</span>
                  </span>
                  <input
                    type="file"
                    className="field__input"
                    accept=".pdf,image/jpeg,image/png"
                    onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                  />
                  <span className="field__message">
                    {file
                      ? `${file.name} · ${formatNumber(
                          Math.max(1, Math.round(file.size / 1024)),
                        )} KB`
                      : t("verification.chooseFile")}
                  </span>
                </label>
                <TextArea
                  className="mt-2"
                  label={t("verification.note")}
                  hint={t("common.optional")}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
                {error ? (
                  <InlineNotice tone="danger" className="mt-2">
                    {error}
                  </InlineNotice>
                ) : null}
                <div className="form-actions">
                  <Button type="submit" loading={busy} iconStart={<IconShield size={16} />}>
                    {busy ? t("verification.submitting") : t("verification.submit")}
                  </Button>
                </div>
              </form>
            ) : (
              <InlineNotice
                tone={status === "VERIFIED" ? "success" : "warning"}
                title={t(statusKey(status))}
              >
                {status === "VERIFIED"
                  ? t("verification.verified")
                  : status === "PENDING"
                    ? t("verification.pendingHint")
                    : t("verification.suspended")}
              </InlineNotice>
            )}
          </section>
        </div>

        <aside className="stack">
          <section className="account-card">
            <h2>{t("verification.why")}</h2>
            <p>{t("verification.whyText")}</p>
            <InlineNotice tone="info">{t("verification.requiredForSelling")}</InlineNotice>
            <div className="form-actions">
              <Link className="btn btn--primary btn--sm" to="/sell">
                {t("verification.openSeller")}
              </Link>
            </div>
          </section>

          <section className="account-card">
            <h2>{t("verification.current")}</h2>
            <div className="info-list">
              <div className="info-list__row">
                <dt>{t("common.status")}</dt>
                <dd>{t(statusKey(status))}</dd>
              </div>
              <div className="info-list__row">
                <dt>{t("auth.university")}</dt>
                <dd>{user.university?.name ?? t("common.notAvailable")}</dd>
              </div>
              <div className="info-list__row">
                <dt>{t("auth.phone")}</dt>
                <dd dir="ltr">{user.phone}</dd>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

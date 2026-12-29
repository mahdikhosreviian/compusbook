import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  LoaderCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import type { ApiError } from "../api/client";
import { useI18n } from "../lib/i18n";
import { formatNumber } from "../lib/format";
import type { AsyncState } from "../lib/useAsync";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "quiet";
export type ButtonSize = "sm" | "md" | "lg";

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  icon,
  children,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}) {
  return (
    <button
      {...rest}
      type={rest.type ?? "button"}
      className={`btn btn-${variant} btn-${size} ${className}`}
      disabled={rest.disabled || loading}
      aria-busy={loading || undefined}
    >
      {loading ? <LoaderCircle className="spin" size={16} /> : icon}
      <span>{children}</span>
    </button>
  );
}

export const IconButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { label: string }
>(function IconButton({ label, children, className = "", ...rest }, ref) {
  return (
    <button
      {...rest}
      ref={ref}
      type={rest.type ?? "button"}
      className={`icon-btn ${className}`}
      aria-label={label}
      title={label}
    >
      {children}
    </button>
  );
});

export type BadgeTone =
  | "neutral"
  | "info"
  | "success"
  | "warning"
  | "danger"
  | "accent"
  | "muted";

export function Badge({
  children,
  tone = "neutral",
  dot = false,
  className = "",
}: {
  children: ReactNode;
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span className={`badge badge-${tone} ${className}`}>
      {dot && <span className="badge-dot" aria-hidden="true" />}
      {children}
    </span>
  );
}

const orderTones: Record<string, BadgeTone> = {
  PENDING: "warning",
  ACCEPTED: "info",
  AWAITING_PAYMENT: "warning",
  PAID: "success",
  READY_FOR_HANDOVER: "success",
  COMPLETED: "success",
  CANCELLATION_REVIEW: "warning",
  CANCELLED: "muted",
  DISPUTED: "danger",
  REFUND_PENDING: "warning",
  REFUNDED: "muted",
  EXPIRED: "muted",
};

export function OrderStatusBadge({ status, label }: { status: string; label: string }) {
  return (
    <Badge tone={orderTones[status] ?? "neutral"} dot>
      {label}
    </Badge>
  );
}

const listingTones: Record<string, BadgeTone> = {
  DRAFT: "neutral",
  ACTIVE: "success",
  RESERVED: "warning",
  SOLD: "accent",
  UNAVAILABLE: "muted",
  REMOVED: "danger",
};

export function ListingStatusBadge({ status, label }: { status: string; label: string }) {
  return <Badge tone={listingTones[status] ?? "neutral"}>{label}</Badge>;
}

export function ConditionBadge({ label }: { label: string }) {
  return <Badge tone="accent">{label}</Badge>;
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const letter = name.trim().slice(0, 1) || "؟";
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}

export function Spinner({ size = 22 }: { size?: number }) {
  return <LoaderCircle size={size} className="spin" aria-hidden="true" />;
}

export function LoadingState({
  rows = 3,
  label,
  compact = false,
}: {
  rows?: number;
  label?: string;
  compact?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div
      className={`state-block state-loading ${compact ? "compact" : ""}`}
      role="status"
      aria-live="polite"
    >
      <div className="state-icon">
        <Spinner size={24} />
      </div>
      <p className="state-label">{label ?? t("state.loading")}</p>
      <div className="skeleton-stack" aria-hidden="true">
        {Array.from({ length: rows }).map((_, index) => (
          <span key={index} className="skeleton-line" style={{ width: `${92 - index * 11}%` }} />
        ))}
      </div>
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  compact = false,
}: {
  error: ApiError | null;
  onRetry?: () => void;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const status = error?.status;
  const isAuth = status === 401;
  const isForbidden = status === 403;
  const title = isAuth
    ? t("state.unauthorizedTitle")
    : isForbidden
      ? t("state.forbiddenTitle")
      : error?.isNetwork
        ? t("state.offline")
        : t("state.errorTitle");
  const body = isAuth
    ? t("state.unauthorizedBody")
    : isForbidden
      ? t("state.forbiddenBody")
      : t("state.errorBody");
  return (
    <div className={`state-block state-error ${compact ? "compact" : ""}`} role="alert">
      <div className="state-icon">
        <CircleAlert size={24} />
      </div>
      <h3>{title}</h3>
      <p>{body}</p>
      {error?.message && !error.isNetwork && (
        <code className="state-code">{error.message}</code>
      )}
      {onRetry && (
        <Button variant="secondary" size="sm" icon={<RefreshCw size={15} />} onClick={onRetry}>
          {t("action.retry")}
        </Button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  body,
  icon,
  action,
  compact = false,
}: {
  title?: string;
  body?: string;
  icon?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className={`state-block state-empty ${compact ? "compact" : ""}`}>
      <div className="state-icon">{icon ?? <Sparkles size={22} />}</div>
      <h3>{title ?? t("state.emptyTitle")}</h3>
      <p>{body ?? t("state.emptyBody")}</p>
      {action}
    </div>
  );
}

export function UnavailableState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="state-block state-unavailable" role="note">
      <div className="state-icon">
        <ShieldAlert size={24} />
      </div>
      <Badge tone="warning">{t("common.apiUnavailable")}</Badge>
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </div>
  );
}

export function AsyncBlock<T>({
  state,
  children,
  loadingRows,
  emptyWhen,
  empty,
}: {
  state: AsyncState<T>;
  children: (data: T) => ReactNode;
  loadingRows?: number;
  emptyWhen?: (data: T) => boolean;
  empty?: ReactNode;
}) {
  if (state.loading) return <LoadingState rows={loadingRows} />;
  if (state.error) return <ErrorState error={state.error} onRetry={state.reload} />;
  if (!state.data) return <EmptyState />;
  if (emptyWhen?.(state.data)) return <>{empty ?? <EmptyState />}</>;
  return <>{children(state.data)}</>;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  children,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div className="page-header-copy">
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p className="page-lede">{description}</p>}
        {children}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="section-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="section-action">{action}</div>}
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className = "",
}: {
  label?: string;
  htmlFor?: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`field ${error ? "has-error" : ""} ${className}`}>
      {label && (
        <label htmlFor={htmlFor}>
          {label}
          {required && <span className="required" aria-hidden="true">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <span className="field-error" role="alert">{error}</span>
      ) : hint ? (
        <span className="field-hint">{hint}</span>
      ) : null}
    </div>
  );
}

export function TextField({
  label,
  hint,
  error,
  className = "",
  id,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  hint?: string;
  error?: string | null;
}) {
  const generated = useId();
  const inputId = id ?? generated;
  return (
    <Field
      label={label}
      htmlFor={inputId}
      hint={hint}
      error={error}
      required={rest.required}
      className={className}
    >
      <input {...rest} id={inputId} className={`input ${error ? "invalid" : ""}`} />
    </Field>
  );
}

export function TextAreaField({
  label,
  hint,
  error,
  compact = false,
  className = "",
  id,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
  hint?: string;
  error?: string | null;
  compact?: boolean;
}) {
  const generated = useId();
  const inputId = id ?? generated;
  return (
    <Field
      label={label}
      htmlFor={inputId}
      hint={hint}
      error={error}
      required={rest.required}
      className={compact ? `compact ${className}` : className}
    >
      <textarea {...rest} id={inputId} className={`input textarea ${error ? "invalid" : ""}`} />
    </Field>
  );
}

export function SelectField({
  label,
  hint,
  error,
  className = "",
  id,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
  hint?: string;
  error?: string | null;
}) {
  const generated = useId();
  const inputId = id ?? generated;
  return (
    <Field
      label={label}
      htmlFor={inputId}
      hint={hint}
      error={error}
      required={rest.required}
      className={className}
    >
      <select {...rest} id={inputId} className={`input select ${error ? "invalid" : ""}`}>
        {children}
      </select>
    </Field>
  );
}

export function SearchBox({
  value,
  onChange,
  onSubmit,
  placeholder,
  label,
  autoFocus = false,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  label?: string;
  autoFocus?: boolean;
}) {
  const { t } = useI18n();
  return (
    <form
      className="search-box"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit?.();
      }}
    >
      <Search size={18} aria-hidden="true" />
      <input
        type="search"
        value={value}
        aria-label={label ?? t("search.queryLabel")}
        placeholder={placeholder ?? t("nav.searchPlaceholder")}
        onChange={(event) => onChange(event.target.value)}
        autoFocus={autoFocus}
      />
      <button className="btn btn-primary btn-sm" type="submit">
        {t("action.search")}
      </button>
    </form>
  );
}

export function Money({
  rial,
  className = "",
  showToman = false,
}: {
  rial: number | null | undefined;
  className?: string;
  showToman?: boolean;
}) {
  const { t, locale } = useI18n();
  if (rial === null || rial === undefined) return <span className={className}>—</span>;
  if (showToman) {
    return (
      <span className={`money ${className}`}>
        <strong>{formatNumber(Math.round(rial / 10), locale)}</strong>
        <small>{t("common.toman")}</small>
      </span>
    );
  }
  return (
    <span className={`money ${className}`}>
      <strong>{formatNumber(rial, locale)}</strong>
      <small>{t("common.rial")}</small>
    </span>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: "default" | "accent" | "warn" | "danger";
}) {
  return (
    <div className={`stat stat-${tone}`}>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      {hint && <span className="stat-hint">{hint}</span>}
    </div>
  );
}

export function Pagination({
  page,
  count,
  pageSize,
  onChange,
}: {
  page: number;
  count: number;
  pageSize: number;
  onChange: (page: number) => void;
}) {
  const { t, dir, locale } = useI18n();
  const pages = Math.max(1, Math.ceil(count / pageSize));
  if (pages <= 1) return null;
  const Prev = dir === "rtl" ? ChevronRight : ChevronLeft;
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;
  return (
    <nav className="pagination" aria-label="Pagination">
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={() => onChange(page - 1)}
        disabled={page <= 1}
      >
        <Prev size={16} />
        {t("pagination.previous")}
      </button>
      <span className="pagination-status">
        {t("pagination.page")} {formatNumber(page, locale)} {t("pagination.of")}{" "}
        {formatNumber(pages, locale)}
      </span>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={() => onChange(page + 1)}
        disabled={page >= pages}
      >
        {t("pagination.next")}
        <Next size={16} />
      </button>
    </nav>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const { t } = useI18n();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="modal-layer" role="presentation">
      <button
        type="button"
        className="modal-backdrop"
        aria-label={t("action.close")}
        onClick={onClose}
        tabIndex={-1}
      />
      <div
        className={`modal ${wide ? "modal-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="modal-head">
          <h2>{title}</h2>
          <IconButton label={t("action.close")} ref={closeRef} onClick={onClose}>
            <X size={18} />
          </IconButton>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: Array<{ id: string; label: string; count?: number }>;
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={active === tab.id}
          className={`tab ${active === tab.id ? "active" : ""}`}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
          {tab.count !== undefined && <span className="tab-count">{formatNumber(tab.count, "en-US")}</span>}
        </button>
      ))}
    </div>
  );
}

export function Steps({
  steps,
  current,
}: {
  steps: string[];
  current: number;
}) {
  return (
    <ol className="steps">
      {steps.map((step, index) => (
        <li
          key={step}
          className={`step ${index === current ? "current" : ""} ${index < current ? "done" : ""}`}
        >
          <span className="step-num">{index + 1}</span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  );
}

export function Reveal({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      node.classList.add("revealed");
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("revealed");
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      className={`reveal ${className}`}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}

export function BackLink({ to, label }: { to: string; label: string }) {
  const { dir } = useI18n();
  return (
    <Link to={to} className="back-link">
      {dir === "rtl" ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}
      {label}
    </Link>
  );
}

export function errorMessage(error: unknown): string | null {
  if (!error) return null;
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return null;
}

export function fieldError(error: ApiError | null, field: string): string | null {
  if (!error || !error.details || typeof error.details !== "object") return null;
  const details = error.details as Record<string, unknown>;
  const value = details[field];
  if (Array.isArray(value)) return value.map(String).join(" ");
  if (typeof value === "string") return value;
  return null;
}

export function useCopy(): [(text: string) => void, boolean] {
  const [copied, setCopied] = useState(false);
  const copy = useCallback((text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  }, []);
  return [copy, copied];
}

export function QuerySummary({ children }: { children: ReactNode }) {
  return <p className="query-summary">{children}</p>;
}

export function InlineNote({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "warn" | "success" | "danger";
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className={`inline-note inline-note-${tone}`}>
      <div>
        {title && <strong>{title}</strong>}
        <div>{children}</div>
      </div>
    </div>
  );
}

export function DataRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="data-row">
      <span className="data-label">{label}</span>
      <span className="data-value">{children}</span>
    </div>
  );
}

export function ArrowPager({
  page,
  pages,
  onChange,
  labels,
}: {
  page: number;
  pages: number;
  onChange: (page: number) => void;
  labels: { prev: string; next: string };
}) {
  const { dir } = useI18n();
  const Prev = dir === "rtl" ? ChevronRight : ChevronLeft;
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;
  return (
    <div className="shelf-controls">
      <IconButton
        label={labels.prev}
        onClick={() => onChange(Math.max(0, page - 1))}
        disabled={page === 0}
      >
        <Prev size={18} />
      </IconButton>
      <IconButton
        label={labels.next}
        onClick={() => onChange(Math.min(pages - 1, page + 1))}
        disabled={page >= pages - 1}
      >
        <Next size={18} />
      </IconButton>
    </div>
  );
}

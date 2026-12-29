import type { ReactNode } from "react";
import { cx } from "../../lib/cx";
import { useI18n } from "../../i18n/I18nContext";
import { errorText } from "../../lib/errors";
import { Button } from "./Button";
import { IconAlert, IconBook, IconInfo, IconSparkles } from "../Icons";

export function Skeleton({
  className,
  width,
  height,
  rounded = true,
}: {
  className?: string;
  width?: string | number;
  height?: string | number;
  rounded?: boolean;
}) {
  return (
    <span
      className={cx("skeleton", rounded && "skeleton--rounded", className)}
      style={{ width, height }}
      aria-hidden="true"
    />
  );
}

export function BookCardSkeleton() {
  return (
    <div className="book-card book-card--skeleton" aria-hidden="true">
      <Skeleton className="book-card__cover-skeleton" height={250} />
      <div className="book-card__body">
        <Skeleton width="72%" height={18} />
        <Skeleton width="48%" height={13} />
        <Skeleton width="35%" height={20} />
      </div>
    </div>
  );
}

export function ShelfSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="shelf__track shelf__track--skeleton">
      {Array.from({ length: count }, (_, index) => (
        <BookCardSkeleton key={index} />
      ))}
    </div>
  );
}

export function PageLoader({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="page-loader" role="status">
      <span className="page-loader__spinner" aria-hidden="true" />
      <span>{label ?? t("common.loading")}</span>
    </div>
  );
}

export function EmptyState({
  title,
  text,
  icon,
  action,
  compact = false,
  className,
}: {
  title: string;
  text?: string;
  icon?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={cx("empty-state", compact && "empty-state--compact", className)}>
      <span className="empty-state__icon" aria-hidden="true">
        {icon ?? <IconBook size={28} />}
      </span>
      <div>
        <h3 className="empty-state__title">{title}</h3>
        {text ? <p className="empty-state__text">{text}</p> : null}
      </div>
      {action ? <div className="empty-state__action">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  title,
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) {
  const { t } = useI18n();
  return (
    <div className="empty-state empty-state--error" role="alert">
      <span className="empty-state__icon" aria-hidden="true">
        <IconAlert size={28} />
      </span>
      <div>
        <h3 className="empty-state__title">{title ?? t("common.error")}</h3>
        <p className="empty-state__text">{errorText(error, t)}</p>
      </div>
      {onRetry ? (
        <div className="empty-state__action">
          <Button variant="secondary" size="sm" onClick={onRetry}>
            {t("common.retry")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export type NoticeTone = "info" | "warning" | "danger" | "success" | "ice" | "emerald";

export function InlineNotice({
  title,
  children,
  tone = "info",
  icon,
  action,
  className,
}: {
  title?: ReactNode;
  children?: ReactNode;
  tone?: NoticeTone;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("notice", `notice--${tone}`, className)} role="note">
      <span className="notice__icon" aria-hidden="true">
        {icon ??
          (tone === "warning" || tone === "danger" ? (
            <IconAlert size={20} />
          ) : tone === "success" ? (
            <IconSparkles size={20} />
          ) : (
            <IconInfo size={20} />
          ))}
      </span>
      <div className="notice__body">
        {title ? <strong className="notice__title">{title}</strong> : null}
        {children ? <div className="notice__text">{children}</div> : null}
      </div>
      {action ? <div className="notice__action">{action}</div> : null}
    </div>
  );
}

export function SectionHeading({
  title,
  hint,
  action,
  id,
}: {
  title: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
  id?: string;
}) {
  return (
    <div className="section-heading">
      <div>
        <h2 className="section-heading__title" id={id}>
          {title}
        </h2>
        {hint ? <p className="section-heading__hint">{hint}</p> : null}
      </div>
      {action ? <div className="section-heading__action">{action}</div> : null}
    </div>
  );
}

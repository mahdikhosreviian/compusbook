import type { ReactNode } from "react";
import { cx } from "../../lib/cx";
import { useI18n } from "../../i18n/I18nContext";
import { IconShield } from "../Icons";
import type { ListingStatus } from "../../api/types";

export type BadgeTone =
  | "neutral"
  | "ice"
  | "emerald"
  | "warning"
  | "danger"
  | "success"
  | "dark"
  | "muted";

export function Badge({
  children,
  tone = "neutral",
  className,
  dot = false,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span className={cx("badge", `badge--${tone}`, className)}>
      {dot ? <span className="badge__dot" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

export function AvailabilityBadge({
  count,
  status,
  className,
}: {
  count?: number;
  status?: ListingStatus;
  className?: string;
}) {
  const { t, formatNumber } = useI18n();
  if (status) {
    if (status === "ACTIVE") {
      return (
        <Badge tone="emerald" dot className={className}>
          {t("availability.available")}
        </Badge>
      );
    }
    if (status === "RESERVED") {
      return (
        <Badge tone="warning" dot className={className}>
          {t("availability.reserved")}
        </Badge>
      );
    }
    if (status === "SOLD") {
      return <Badge tone="muted" className={className}>{t("availability.sold")}</Badge>;
    }
    return <Badge tone="danger" className={className}>{t("availability.unavailable")}</Badge>;
  }
  if (count && count > 0) {
    return (
      <Badge tone="emerald" dot className={className}>
        {count === 1
          ? t("availability.available")
          : t("availability.copies", { count: formatNumber(count) })}
      </Badge>
    );
  }
  return <Badge tone="danger" className={className}>{t("availability.unavailable")}</Badge>;
}

export function StudentVerifiedBadge({
  verified,
  compact = false,
}: {
  verified: boolean;
  compact?: boolean;
}) {
  const { t } = useI18n();
  if (!verified) {
    if (compact) return null;
    return <Badge tone="muted">{t("listing.sellerUnverified")}</Badge>;
  }
  return (
    <Badge tone="emerald" className="badge--verified">
      <IconShield size={14} />
      {t("listing.sellerVerified")}
    </Badge>
  );
}

export function PriceDisplay({
  rial,
  from = false,
  className,
  size = "md",
}: {
  rial: number;
  from?: boolean;
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const { t, formatToman } = useI18n();
  return (
    <span className={cx("price", `price--${size}`, className)} title={`${rial.toLocaleString()} ${t("common.rial")}`}>
      {from ? <span className="price__from">{t("common.from")}</span> : null}
      <span className="price__value">{formatToman(rial, { withUnit: false })}</span>
      <span className="price__unit">{t("common.toman")}</span>
    </span>
  );
}

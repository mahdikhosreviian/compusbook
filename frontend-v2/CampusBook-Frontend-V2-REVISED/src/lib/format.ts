import type { MessageKey } from "./i18n";

export type TFn = (key: MessageKey) => string;

export function formatNumber(value: number | null | undefined, locale: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat(locale).format(value);
}

export function formatMoney(
  rial: number | null | undefined,
  locale: string,
  rialLabel: string,
): string {
  if (rial === null || rial === undefined) return "—";
  return `${formatNumber(rial, locale)} ${rialLabel}`;
}

export function formatToman(
  rial: number | null | undefined,
  locale: string,
  tomanLabel: string,
): string {
  if (rial === null || rial === undefined) return "—";
  return `${formatNumber(Math.round(rial / 10), locale)} ${tomanLabel}`;
}

export function formatDate(value: string | null | undefined, locale: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

export function formatDateTime(value: string | null | undefined, locale: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatRelative(value: string | null | undefined, locale: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const diff = date.getTime() - Date.now();
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (abs < 60_000) return rtf.format(Math.round(diff / 1000), "second");
  if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), "minute");
  if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), "hour");
  if (abs < 2_592_000_000) return rtf.format(Math.round(diff / 86_400_000), "day");
  return formatDate(value, locale);
}

export function formatCondition(value: string, t: TFn): string {
  const key = `condition.${value}` as MessageKey;
  return t(key);
}

export function formatListingStatus(value: string, t: TFn): string {
  const key = `listingStatus.${value}` as MessageKey;
  return t(key);
}

export function formatOrderStatus(value: string, t: TFn): string {
  const key = `orderStatus.${value}` as MessageKey;
  return t(key);
}

export function formatPaymentStatus(value: string | null, t: TFn): string {
  if (!value) return t("state.none");
  const key = `paymentStatus.${value}` as MessageKey;
  return t(key);
}

export function formatVerification(value: string | null | undefined, t: TFn): string {
  if (!value) return t("verification.UNVERIFIED");
  const key = `verification.${value}` as MessageKey;
  return t(key);
}

export function discountPercent(price: number, compareAt: number | null | undefined): number | null {
  if (!compareAt || compareAt <= price) return null;
  return Math.round(((compareAt - price) / compareAt) * 100);
}

export function initials(name: string): string {
  const clean = name.trim();
  if (!clean) return "؟";
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0].slice(0, 1)}${parts[1].slice(0, 1)}`;
}

import { ApiError } from "../api/client";

const CODE_KEYS: Record<string, string> = {
  network_error: "error.network",
  phone_not_verified: "error.phoneNotVerified",
  account_inactive: "error.accountInactive",
  no_active_account: "error.invalidCredentials",
  invalid_credentials: "error.invalidCredentials",
  student_not_verified: "error.studentNotVerified",
  listing_reserved: "error.listingReserved",
  offer_not_active: "error.offerNotActive",
  offer_expired: "error.offerExpired",
  offer_out_of_stock: "error.offerOutOfStock",
  order_not_ready: "error.orderNotReady",
  handover_disabled: "error.handoverDisabled",
  postal_delivery_disabled: "error.postalDeliveryDisabled",
  not_offer_owner: "error.notOfferOwner",
  payment_provider_disabled: "error.providerDisabled",
  provider_disabled: "error.providerDisabled",
  provider_not_approved: "error.providerNotApproved",
  provider_not_approved_error: "error.providerNotApproved",
  completed_order_requires_dispute: "error.completedDispute",
  reservation_expired: "error.reservationExpired",
  quote_expired: "error.quoteExpired",
  order_not_payable: "error.orderNotPayable",
  active_payment_exists: "error.activePaymentExists",
  listing_not_reserved: "error.listingNotReserved",
  rate_limited: "error.rateLimited",
  too_many_requests: "error.rateLimited",
  throttled: "error.rateLimited",
  not_found: "error.notFound",
  permission_denied: "error.forbidden",
  authentication_failed: "error.unauthorized",
  token_not_valid: "error.unauthorized",
  conflict: "error.conflict",
  catalog_in_use: "error.catalogInUse",
  invalid_state_transition: "error.conflict",
  validation_error: "error.validation",
};

type Translate = (key: string, vars?: Record<string, string | number>) => string;

const MESSAGE_MAP: Array<[RegExp, string]> = [
  [/passwords do not match/i, "رمز عبور و تکرار آن یکسان نیستند."],
  [/this field is required/i, "این فیلد الزامی است."],
  [/this field may not be blank/i, "این فیلد نمی‌تواند خالی باشد."],
  [/enter a valid phone number/i, "شماره موبایل معتبر نیست."],
  [/no active account/i, "شماره موبایل یا رمز عبور درست نیست."],
  [/only verified students/i, "برای این عملیات باید دانشجوی تأییدشده باشید."],
  [/reserved/i, "این نسخه رزرو شده است."],
  [/not ready/i, "وضعیت فعلی اجازه این کار را نمی‌دهد."],
  [/too many/i, "درخواست‌ها بیش از حد مجاز است. کمی بعد دوباره تلاش کنید."],
  [/network/i, "ارتباط با سرور برقرار نشد."],
  [/not found/i, "مورد درخواستی پیدا نشد."],
  [/not allowed/i, "اجازه انجام این کار را ندارید."],
  [/invalid/i, "اطلاعات واردشده معتبر نیست."],
];

function localizeKnownMessage(message: string): string | null {
  for (const [pattern, replacement] of MESSAGE_MAP) {
    if (pattern.test(message)) return replacement;
  }
  return null;
}

export function errorText(error: unknown, t: Translate): string {
  if (error instanceof ApiError) {
    if (error.isNetwork) return t("error.network");
    const key = CODE_KEYS[error.code];
    if (key) return t(key);
    if (error.status === 401) return t("error.unauthorized");
    if (error.status === 403) return t("error.forbidden");
    if (error.status === 404) return t("error.notFound");
    if (error.status === 409) return t("error.conflict");
    if (error.status === 429) return t("error.rateLimited");
    const localized = localizeKnownMessage(error.message);
    if (localized) return localized;
    if (error.status === 400) return t("error.validation");
    return t("error.unknown");
  }
  if (error instanceof Error) {
    return localizeKnownMessage(error.message) ?? t("error.unknown");
  }
  return t("error.unknown");
}

export function errorFields(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError)) return {};
  const details = error.details;
  if (!details || typeof details !== "object") return {};
  const result: Record<string, string> = {};
  for (const [field, value] of Object.entries(details as Record<string, unknown>)) {
    if (typeof value === "string") {
      result[field] = value;
    } else if (Array.isArray(value) && typeof value[0] === "string") {
      result[field] = value[0];
    } else if (value && typeof value === "object") {
      const nested = Object.values(value as Record<string, unknown>).find(
        (entry) => typeof entry === "string",
      );
      if (typeof nested === "string") result[field] = nested;
    }
  }
  return result;
}

export function fieldError(
  fields: Record<string, string>,
  name: string,
  _t: Translate,
): string | undefined {
  const raw = fields[name];
  if (!raw) return undefined;
  return localizeKnownMessage(raw) ?? raw;
}

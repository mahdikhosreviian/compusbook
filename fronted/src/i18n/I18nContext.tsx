import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { messages, type Lang } from "./translations";

type I18nValue = {
  lang: Lang;
  dir: "rtl" | "ltr";
  locale: string;
  setLang: (lang: Lang) => void;
  toggleLang: () => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
  formatNumber: (value: number) => string;
  formatToman: (rial: number, options?: { withUnit?: boolean }) => string;
  formatDate: (value: string | Date | null | undefined) => string;
  formatDateTime: (value: string | Date | null | undefined) => string;
  formatRelative: (value: string | Date | null | undefined) => string;
};

const I18nContext = createContext<I18nValue | null>(null);
const LANG_KEY = "campusbook.lang";

function initialLang(): Lang {
  try {
    const saved = window.localStorage.getItem(LANG_KEY);
    if (saved === "fa" || saved === "en") return saved;
  } catch {
    /* ignore */
  }
  return "fa";
}

function interpolate(
  template: string,
  vars?: Record<string, string | number>,
): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in vars ? String(vars[key]) : match,
  );
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const dir = lang === "fa" ? "rtl" : "ltr";
  const locale = lang === "fa" ? "fa-IR" : "en-US";

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    document.documentElement.dataset.lang = lang;
    try {
      window.localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* ignore */
    }
  }, [lang, dir]);

  const setLang = useCallback((next: Lang) => setLangState(next), []);
  const toggleLang = useCallback(
    () => setLangState((current) => (current === "fa" ? "en" : "fa")),
    [],
  );

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      const template = messages[lang][key] ?? messages.fa[key] ?? key;
      return interpolate(template, vars);
    },
    [lang],
  );

  const formatNumber = useCallback(
    (value: number) =>
      new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(
        Number.isFinite(value) ? value : 0,
      ),
    [locale],
  );

  const formatToman = useCallback(
    (rial: number, options: { withUnit?: boolean } = {}) => {
      const toman = Math.round((Number.isFinite(rial) ? rial : 0) / 10);
      const number = new Intl.NumberFormat(locale, {
        maximumFractionDigits: 0,
      }).format(toman);
      return options.withUnit === false
        ? number
        : `${number} ${messages[lang]["common.toman"]}`;
    },
    [lang, locale],
  );

  const formatDate = useCallback(
    (value: string | Date | null | undefined) => {
      if (!value) return "—";
      const date = value instanceof Date ? value : new Date(value);
      if (Number.isNaN(date.getTime())) return "—";
      return new Intl.DateTimeFormat(
        lang === "fa" ? "fa-IR-u-ca-persian" : "en-US",
        {
          year: "numeric",
          month: "short",
          day: "numeric",
        },
      ).format(date);
    },
    [lang],
  );

  const formatDateTime = useCallback(
    (value: string | Date | null | undefined) => {
      if (!value) return "—";
      const date = value instanceof Date ? value : new Date(value);
      if (Number.isNaN(date.getTime())) return "—";
      return new Intl.DateTimeFormat(
        lang === "fa" ? "fa-IR-u-ca-persian" : "en-US",
        {
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        },
      ).format(date);
    },
    [lang],
  );

  const formatRelative = useCallback(
    (value: string | Date | null | undefined) => {
      if (!value) return "—";
      const date = value instanceof Date ? value : new Date(value);
      if (Number.isNaN(date.getTime())) return "—";
      const diffSeconds = Math.round((date.getTime() - Date.now()) / 1000);
      const abs = Math.abs(diffSeconds);
      const formatter = new Intl.RelativeTimeFormat(
        lang === "fa" ? "fa-IR" : "en-US",
        { numeric: "auto" },
      );
      if (abs < 60) return formatter.format(diffSeconds, "second");
      if (abs < 3600)
        return formatter.format(Math.round(diffSeconds / 60), "minute");
      if (abs < 86400)
        return formatter.format(Math.round(diffSeconds / 3600), "hour");
      if (abs < 2592000)
        return formatter.format(Math.round(diffSeconds / 86400), "day");
      if (abs < 31536000)
        return formatter.format(Math.round(diffSeconds / 2592000), "month");
      return formatter.format(Math.round(diffSeconds / 31536000), "year");
    },
    [lang],
  );

  const value = useMemo<I18nValue>(
    () => ({
      lang,
      dir,
      locale,
      setLang,
      toggleLang,
      t,
      formatNumber,
      formatToman,
      formatDate,
      formatDateTime,
      formatRelative,
    }),
    [
      lang,
      dir,
      locale,
      setLang,
      toggleLang,
      t,
      formatNumber,
      formatToman,
      formatDate,
      formatDateTime,
      formatRelative,
    ],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside I18nProvider");
  return value;
}

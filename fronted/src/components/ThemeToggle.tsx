import { useTheme } from "../context/ThemeContext";
import { useI18n } from "../i18n/I18nContext";
import { IconMoon, IconSun } from "./Icons";
import { cx } from "../lib/cx";

type ThemeToggleProps = {
  className?: string;
  labeled?: boolean;
};

export default function ThemeToggle({ className, labeled = false }: ThemeToggleProps) {
  const { t } = useI18n();
  const { isDark, toggleTheme } = useTheme();
  const label = isDark ? t("theme.switchToLight") : t("theme.switchToDark");

  return (
    <button
      type="button"
      className={cx("theme-toggle", className)}
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={isDark}
      title={label}
    >
      <span className="theme-toggle__icon" aria-hidden="true">
        {isDark ? <IconSun size={18} /> : <IconMoon size={17} />}
      </span>
      {labeled ? (
        <span className="theme-toggle__label">
          {isDark ? t("theme.light") : t("theme.dark")}
        </span>
      ) : null}
    </button>
  );
}

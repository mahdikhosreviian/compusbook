import { Link } from "react-router-dom";
import { useI18n } from "../i18n/I18nContext";
import { usePageMeta } from "../hooks/useUtilities";

export default function NotFoundPage() {
  const { t } = useI18n();
  usePageMeta(t("notFound.title"), t("notFound.text"));
  return (
    <div className="container not-found">
      <span className="not-found__code" aria-hidden="true">
        404
      </span>
      <h1>{t("notFound.title")}</h1>
      <p>{t("notFound.text")}</p>
      <div className="row">
        <Link className="btn btn--primary btn--md" to="/">
          {t("notFound.home")}
        </Link>
        <Link className="btn btn--ghost btn--md" to="/search">
          {t("common.search")}
        </Link>
        <Link className="btn btn--ghost btn--md" to="/support">
          {t("common.support")}
        </Link>
      </div>
    </div>
  );
}

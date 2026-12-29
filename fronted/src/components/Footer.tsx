import { Link } from "react-router-dom";
import { useI18n } from "../i18n/I18nContext";
import { IconBook } from "./Icons";

export default function Footer() {
  const { t, lang, formatNumber } = useI18n();
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="site-footer__top">
          <div>
            <Link to="/" className="brand" aria-label="CampusBook">
              <span className="brand__mark" aria-hidden="true">
                <IconBook size={22} />
              </span>
              <span className="brand__text">
                <span className="brand__wordmark">CampusBook</span>
                <span className="brand__sub">University Book Market</span>
              </span>
            </Link>
            <p className="site-footer__about">
              {t("footer.temporaryLogo")} {t("footer.noSlogan")}
            </p>
            <p className="site-footer__about" lang={lang === "fa" ? "en" : "fa"}>
              {t("footer.palette")}
            </p>
          </div>

          <div className="footer-col">
            <h3>{t("footer.shop")}</h3>
            <Link to="/search">{t("footer.allBooks")}</Link>
            <Link to="/search?sort=-created_at">{t("footer.newListings")}</Link>
            <Link to="/discover">{t("footer.discover")}</Link>
            <Link to="/sell">{t("footer.sell")}</Link>
            <Link to="/requests">{t("footer.requests")}</Link>
          </div>

          <div className="footer-col">
            <h3>{t("footer.account")}</h3>
            <Link to="/account">{t("footer.account")}</Link>
            <Link to="/orders">{t("footer.orders")}</Link>
            <Link to="/wishlist">{t("footer.wishlist")}</Link>
            <Link to="/verification">{t("footer.verification")}</Link>
          </div>

          <div className="footer-col">
            <h3>{t("footer.info")}</h3>
            <Link to="/support">{t("footer.support")}</Link>
            <Link to="/support#rules">{t("footer.rules")}</Link>
            <Link to="/support#about">{t("footer.about")}</Link>
            <Link to="/support#about">{t("footer.aboutLink")}</Link>
          </div>
        </div>

        <div className="site-footer__bottom">
          <span>{t("footer.rights", { year: formatNumber(new Date().getFullYear()) })}</span>
          <div className="site-footer__bottom-links">
            <Link to="/support#rules">{t("footer.rules")}</Link>
            <Link to="/support">{t("footer.support")}</Link>
            <span>{t("footer.temporaryLogo")}</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

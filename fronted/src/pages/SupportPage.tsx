import { Link } from "react-router-dom";
import { useI18n } from "../i18n/I18nContext";
import { usePageMeta } from "../hooks/useUtilities";
import { Badge } from "../components/ui/Badge";
import { InlineNotice, SectionHeading } from "../components/ui/States";
import {
  IconBook,
  IconCart,
  IconFlag,
  IconInfo,
  IconMessage,
  IconPackage,
  IconShield,
  IconWallet,
} from "../components/Icons";

const GUIDES = [
  {
    key: "buy",
    title: "support.guideBuy",
    text: "support.guideBuyText",
    to: "/search",
    icon: <IconCart size={20} />,
  },
  {
    key: "sell",
    title: "support.guideSell",
    text: "support.guideSellText",
    to: "/sell",
    icon: <IconWallet size={20} />,
  },
  {
    key: "verify",
    title: "support.guideVerify",
    text: "support.guideVerifyText",
    to: "/verification",
    icon: <IconShield size={20} />,
  },
  {
    key: "report",
    title: "support.guideReport",
    text: "support.guideReportText",
    to: "/search?tab=listings",
    icon: <IconFlag size={20} />,
  },
];

const RULES = [
  { key: "honesty", title: "support.ruleHonesty", text: "support.ruleHonestyText" },
  { key: "payments", title: "support.rulePayments", text: "support.rulePaymentsText" },
  { key: "privacy", title: "support.rulePrivacy", text: "support.rulePrivacyText" },
  { key: "reports", title: "support.ruleReports", text: "support.ruleReportsText" },
];

export default function SupportPage() {
  const { t } = useI18n();
  usePageMeta(t("support.title"), t("support.subtitle"));

  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__copy">
          <span className="eyebrow">{t("common.support")}</span>
          <h1>{t("support.title")}</h1>
          <p>{t("support.subtitle")}</p>
        </div>
        <div className="page-head__actions">
          <Link className="btn btn--ghost btn--sm" to="/orders">
            {t("support.orders")}
          </Link>
        </div>
      </div>

      <InlineNotice tone="warning" title={t("support.noTickets")}>
        {t("support.noTicketsHint")}
      </InlineNotice>

      <section className="mt-2" aria-labelledby="support-guides">
        <SectionHeading
          id="support-guides"
          title={t("support.guidanceTitle")}
          hint={t("support.subtitle")}
        />
        <div className="support-grid">
          {GUIDES.map((guide) => (
            <Link key={guide.key} className="support-card" to={guide.to}>
              <span className="support-card__icon" aria-hidden="true">
                {guide.icon}
              </span>
              <h3>{t(guide.title)}</h3>
              <p>{t(guide.text)}</p>
              <span className="link-arrow">{t("common.readMore")}</span>
            </Link>
          ))}
        </div>
      </section>

      <div className="support-grid mt-2">
        <section className="account-card">
          <div className="row">
            <IconPackage size={20} />
            <h2 className="mt-0">{t("support.followTitle")}</h2>
          </div>
          <div className="stack">
            <Link className="link-arrow" to="/orders">
              {t("support.orders")}
            </Link>
            <Link className="link-arrow" to="/requests">
              {t("support.bookRequest")}
            </Link>
            <Link className="link-arrow" to="/verification">
              {t("support.verification")}
            </Link>
            <Link className="link-arrow" to="/notifications">
              {t("common.notifications")}
            </Link>
            <Link className="link-arrow" to="/wishlist">
              {t("common.wishlist")}
            </Link>
          </div>
        </section>

        <section className="account-card">
          <div className="row">
            <IconMessage size={20} />
            <h2 className="mt-0">{t("chat.button")}</h2>
          </div>
          <p className="small muted">{t("chat.unavailableText")}</p>
          <InlineNotice tone="info">{t("support.chatUnavailable")}</InlineNotice>
        </section>

        <section className="account-card">
          <div className="row">
            <IconInfo size={20} />
            <h2 className="mt-0">{t("support.contact")}</h2>
          </div>
          <p className="small muted">{t("support.contactMissing")}</p>
          <p className="small muted">{t("footer.temporaryLogo")}</p>
          <Link className="link-arrow" to="/support#about">
            {t("support.aboutTitle")}
          </Link>
        </section>
      </div>

      <section id="about" className="account-card mt-2">
        <div className="row">
          <IconBook size={22} />
          <div>
            <h2 className="mt-0">{t("support.aboutTitle")}</h2>
            <p className="small muted">{t("support.aboutText")}</p>
          </div>
        </div>
        <div className="row mt-1">
          <Badge tone="ice">Arctic Ice</Badge>
          <Badge tone="emerald">Midnight Emerald</Badge>
          <Badge tone="muted" className="badge--wrap">
            {t("footer.temporaryLogo")}
          </Badge>
        </div>
      </section>

      <section id="rules" className="mt-2" aria-labelledby="support-rules">
        <SectionHeading
          id="support-rules"
          title={t("support.rulesTitle")}
          hint={t("support.rulesIntro")}
        />
        <div className="support-grid">
          {RULES.map((rule) => (
            <article key={rule.key} className="support-card">
              <span className="support-card__icon" aria-hidden="true">
                <IconShield size={20} />
              </span>
              <h3>{t(rule.title)}</h3>
              <p>{t(rule.text)}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

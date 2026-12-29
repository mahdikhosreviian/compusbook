import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useI18n } from "../i18n/I18nContext";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useNotifications } from "../context/NotificationsContext";
import { useWishlist } from "../context/WishlistContext";
import {
  IconBell,
  IconBook,
  IconCart,
  IconClose,
  IconHeart,
  IconLogout,
  IconMenu,
  IconPackage,
  IconSearch,
  IconSettings,
  IconShield,
  IconSparkles,
  IconUser,
  IconWallet,
} from "./Icons";
import { SearchOverlay } from "./SearchOverlay";
import ThemeToggle from "./ThemeToggle";
import { cx } from "../lib/cx";

function Brand() {
  return (
    <Link to="/" className="brand" aria-label="CampusBook">
      <span className="brand__mark" aria-hidden="true">
        <IconBook size={23} />
      </span>
      <span className="brand__text">
        <span className="brand__wordmark">CampusBook</span>
        <span className="brand__sub">University Book Market</span>
      </span>
    </Link>
  );
}

export default function Header() {
  const { t, lang, toggleLang } = useI18n();
  const { isAuthenticated, user, isStaff, logout } = useAuth();
  const cart = useCart();
  const wishlist = useWishlist();
  const { unread } = useNotifications();
  const navigate = useNavigate();
  const location = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const lastScrollY = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const delta = y - lastScrollY.current;
      setScrolled(y > 8);
      if (y > 140 && delta > 6) setHidden(true);
      else if (y <= 140 || delta < -6) setHidden(false);
      lastScrollY.current = y;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setDrawerOpen(false);
    setAccountOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (event.key === "/" && !typing && !searchOpen) {
        event.preventDefault();
        setSearchOpen(true);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [searchOpen]);

  useEffect(() => {
    if (!accountOpen) return;
    const onDown = (event: MouseEvent) => {
      if (!accountRef.current?.contains(event.target as Node)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [accountOpen]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [drawerOpen]);

  return (
    <>
      <a className="skip-link" href="#main-content">
        {t("nav.skip")}
      </a>
      <header className={cx("site-header", scrolled && "is-scrolled", hidden && "is-hidden")}>
        <div className="container site-header__inner">
          <button
            type="button"
            className="icon-btn header-burger"
            onClick={() => setDrawerOpen(true)}
            aria-label={t("nav.openMenu")}
          >
            <IconMenu size={22} />
          </button>

          <Brand />

          <button
            type="button"
            className="header-search"
            onClick={() => setSearchOpen(true)}
            aria-label={t("header.searchPlaceholder")}
          >
            <IconSearch size={18} />
            <span className="grow" style={{ textAlign: "start", opacity: 0.72 }}>
              {t("header.searchPlaceholder")}
            </span>
            <kbd>/</kbd>
          </button>

          <nav className="header-nav" aria-label={t("nav.main")}>
            <NavLink to="/discover" className={({ isActive }) => (isActive ? "is-active" : undefined)}>
              {t("common.discover")}
            </NavLink>
            <NavLink to="/requests">{t("requests.title")}</NavLink>
            <NavLink to="/sell">{t("common.sell")}</NavLink>
          </nav>

          <div className="header-actions">
            <button
              type="button"
              className="lang-toggle"
              onClick={toggleLang}
              aria-label={t("nav.languageSwitch")}
            >
              <span aria-hidden="true">{lang === "fa" ? "EN" : "فا"}</span>
            </button>
            <ThemeToggle className="header-theme-toggle" />
            <Link
              to="/wishlist"
              className="icon-btn header-wishlist-btn"
              aria-label={t("header.wishlist")}
            >
              <IconHeart size={20} />
              {wishlist.books.length + wishlist.listings.length > 0 ? (
                <span className="icon-btn__count">
                  {wishlist.books.length + wishlist.listings.length}
                </span>
              ) : null}
            </Link>
            <Link
              to="/notifications"
              className="icon-btn header-notifications"
              aria-label={t("header.notifications")}
            >
              <IconBell size={20} />
              {unread > 0 ? (
                <span className="icon-btn__count icon-btn__count--alert">
                  {unread > 99 ? "99+" : unread}
                </span>
              ) : null}
            </Link>
            <Link to="/cart" className="icon-btn" aria-label={t("header.cart")}>
              <IconCart size={20} />
              {cart.count > 0 ? <span className="icon-btn__count">{cart.count}</span> : null}
            </Link>

            <div className="header-user" ref={accountRef}>
              {isAuthenticated && user ? (
                <>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setAccountOpen((value) => !value)}
                    aria-label={t("header.account")}
                    aria-expanded={accountOpen}
                  >
                    <IconUser size={20} />
                  </button>
                  {accountOpen ? (
                    <div className="account-menu">
                      <div className="account-menu__head">
                        <span className="account-menu__name">{user.full_name || t("common.account")}</span>
                        <span className="account-menu__phone">{user.phone}</span>
                      </div>
                      <Link to="/account">
                        <IconUser size={16} /> {t("account.profile")}
                      </Link>
                      <Link to="/orders">
                        <IconPackage size={16} /> {t("common.orders")}
                      </Link>
                      <Link to="/notifications">
                        <IconBell size={16} /> {t("common.notifications")}
                      </Link>
                      <Link to="/sell">
                        <IconWallet size={16} /> {t("seller.title")}
                      </Link>
                      <Link to="/verification">
                        <IconShield size={16} /> {t("account.verification")}
                      </Link>
                      {isStaff ? (
                        <Link to="/admin">
                          <IconSettings size={16} /> {t("account.admin")}
                        </Link>
                      ) : null}
                      <hr />
                      <button
                        type="button"
                        className="is-danger"
                        onClick={() => {
                          setAccountOpen(false);
                          void logout().then(() => navigate("/"));
                        }}
                      >
                        <IconLogout size={16} /> {t("common.logout")}
                      </button>
                    </div>
                  ) : null}
                </>
              ) : (
                <Link className="btn btn--primary btn--sm header-login" to="/auth">
                  <IconUser size={16} />
                  <span>{t("header.loginCta")}</span>
                </Link>
              )}
            </div>

            <Link className="btn btn--emerald btn--sm header-sell" to="/sell">
              <IconSparkles size={15} />
              {t("header.sellCta")}
            </Link>
          </div>
        </div>
      </header>

      {drawerOpen ? (
        <>
          <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} />
          <aside className="mobile-drawer" role="dialog" aria-modal="true" aria-label={t("nav.mobile")}>
            <div className="mobile-drawer__head">
              <Brand />
              <button
                type="button"
                className="icon-button icon-button--plain"
                onClick={() => setDrawerOpen(false)}
                aria-label={t("nav.closeMenu")}
              >
                <IconClose size={20} />
              </button>
            </div>
            <div className="mobile-drawer__body">
              <Link to="/">
                <IconBook size={18} /> {t("common.home")}
              </Link>
              <Link to="/discover">
                <IconSparkles size={18} /> {t("common.discover")}
              </Link>
              <Link to="/search">
                <IconSearch size={18} /> {t("common.search")}
              </Link>
              <Link to="/requests">
                <IconPackage size={18} /> {t("requests.title")}
              </Link>
              <Link to="/sell">
                <IconWallet size={18} /> {t("common.sell")}
              </Link>
              <Link to="/wishlist">
                <IconHeart size={18} /> {t("common.wishlist")}
              </Link>
              <div className="mobile-drawer__label">{t("common.account")}</div>
              {isAuthenticated ? (
                <>
                  <Link to="/account">
                    <IconUser size={18} /> {t("account.profile")}
                  </Link>
                  <Link to="/orders">
                    <IconPackage size={18} /> {t("common.orders")}
                  </Link>
                  <Link to="/notifications">
                    <IconBell size={18} /> {t("common.notifications")}
                  </Link>
                  <Link to="/verification">
                    <IconShield size={18} /> {t("account.verification")}
                  </Link>
                  {isStaff ? (
                    <Link to="/admin">
                      <IconSettings size={18} /> {t("account.admin")}
                    </Link>
                  ) : null}
                </>
              ) : (
                <>
                  <Link to="/auth">
                    <IconUser size={18} /> {t("header.loginCta")}
                  </Link>
                  <Link to="/auth?mode=register">
                    <IconSparkles size={18} /> {t("common.register")}
                  </Link>
                </>
              )}
              <div className="mobile-drawer__label">{t("common.support")}</div>
              <Link to="/support">
                <IconShield size={18} /> {t("common.support")}
              </Link>
            </div>
            <div className="mobile-drawer__foot">
              <button type="button" className="btn btn--secondary btn--block" onClick={toggleLang}>
                {lang === "fa" ? "English" : "فارسی"}
              </button>
              <ThemeToggle
                className="btn btn--secondary btn--block theme-toggle--panel"
                labeled
              />
            </div>
          </aside>
        </>
      ) : null}

      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}

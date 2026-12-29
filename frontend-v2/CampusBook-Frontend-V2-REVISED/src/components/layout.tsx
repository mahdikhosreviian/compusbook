import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  BookOpen,
  ChevronDown,
  Gem,
  Globe2,
  House,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Package,
  Palette,
  PlusCircle,
  Search,
  ShieldCheck,
  ShoppingBag,
  Snowflake,
  Sparkles,
  Store,
  UserRound,
  X,
} from "lucide-react";
import { useI18n } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import { useAuth } from "../lib/auth";
import { useCart } from "../lib/cart";
import { notificationsApi } from "../api/endpoints";
import { formatNumber } from "../lib/format";
import { Badge, IconButton } from "../components/ui";
import { SearchOverlay } from "./SearchOverlay";

export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <span className="brand-orbit" />
      <BookOpen size={20} />
    </span>
  );
}

function navClass({ isActive }: { isActive: boolean }) {
  return `nav-link ${isActive ? "active" : ""}`;
}

/** A tiny CSS book: open in day mode, closed at night. */
function BookModeIcon({ open }: { open: boolean }) {
  return (
    <span className={`book-mode ${open ? "is-open" : "is-closed"}`} aria-hidden="true">
      <span className="book-mode-page book-mode-page-left" />
      <span className="book-mode-page book-mode-page-right" />
      <span className="book-mode-spine" />
    </span>
  );
}

export function Header() {
  const { t, lang, toggleLang } = useI18n();
  const { palette, togglePalette, mode, toggleMode } = useTheme();
  const { user, isAdmin, isVerified, signOut } = useAuth();
  const cart = useCart();
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const accountRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setMobileOpen(false);
    setAccountOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!accountOpen) return;
    const onClick = (event: MouseEvent) => {
      if (!accountRef.current?.contains(event.target as Node)) setAccountOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAccountOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [accountOpen]);

  useEffect(() => {
    if (!user) {
      setUnread(0);
      return;
    }
    let active = true;
    const load = () => {
      notificationsApi
        .unreadCount()
        .then((data) => {
          if (active) setUnread(data.unread_count);
        })
        .catch(() => {
          /* A badge must never block the header. */
        });
    };
    load();
    const timer = window.setInterval(load, 120_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [user, location.pathname]);

  const onSignOut = async () => {
    await signOut();
    setAccountOpen(false);
    navigate("/");
  };

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <Link to="/" className="brand" aria-label={t("app.name")}>
            <BrandMark />
            <span className="brand-word">
              Campus<span>Book</span>
            </span>
          </Link>

          <nav className="main-nav" aria-label={t("nav.menu")}>
            <NavLink to="/" end className={navClass}>
              {t("nav.home")}
            </NavLink>
            <NavLink to="/catalog" className={navClass}>
              {t("nav.catalog")}
            </NavLink>
            <NavLink to="/discover" className={navClass}>
              {t("nav.discover")}
            </NavLink>
            <NavLink to="/account/book-requests" className={navClass}>
              {t("nav.sourcing")}
            </NavLink>
            {isAdmin && (
              <NavLink to="/admin" className={navClass}>
                {t("nav.admin")}
              </NavLink>
            )}
          </nav>

          <div className="header-actions">
            <button
              type="button"
              className="header-search"
              onClick={() => setSearchOpen(true)}
              aria-label={t("nav.search")}
            >
              <Search size={16} />
              <span>{t("nav.search")}</span>
              <kbd>⌘K</kbd>
            </button>

            <IconButton
              label={`${t("mode.switch")}: ${mode === "light" ? t("mode.light") : t("mode.dark")}`}
              onClick={toggleMode}
              className="header-tool mode-tool"
              aria-pressed={mode === "light"}
            >
              <BookModeIcon open={mode === "light"} />
            </IconButton>

            <IconButton
              label={`${t("nav.palette")}: ${palette === "arctic" ? t("palette.arctic") : t("palette.emerald")}`}
              onClick={togglePalette}
              className="header-tool"
            >
              <Palette size={18} />
              <span className="tool-glyph">
                {palette === "arctic" ? <Snowflake size={10} /> : <Gem size={10} />}
              </span>
            </IconButton>

            <IconButton
              label={`${t("lang.switch")}: ${lang === "fa" ? "English" : "فارسی"}`}
              onClick={toggleLang}
              className="header-tool lang-tool"
            >
              <Globe2 size={17} />
              <span className="lang-code">{lang === "fa" ? "EN" : "FA"}</span>
            </IconButton>

            <Link to="/cart" className="icon-btn cart-btn" aria-label={t("nav.cart")}>
              <ShoppingBag size={18} />
              {cart.count > 0 && (
                <span className="cart-count">{formatNumber(cart.count, "en-US")}</span>
              )}
            </Link>

            {user ? (
              <div className="account-menu" ref={accountRef}>
                <button
                  type="button"
                  className="account-trigger"
                  onClick={() => setAccountOpen((value) => !value)}
                  aria-expanded={accountOpen}
                  aria-haspopup="menu"
                >
                  <span className="account-avatar">{user.full_name.slice(0, 1) || "C"}</span>
                  <span className="account-name">{user.full_name.split(" ")[0]}</span>
                  <ChevronDown size={14} />
                  {unread > 0 && <span className="unread-dot" aria-hidden="true" />}
                </button>
                {accountOpen && (
                  <div className="account-dropdown" role="menu">
                    <div className="account-dropdown-head">
                      <strong>{user.full_name}</strong>
                      <span>{user.phone}</span>
                      <Badge tone={user.profile_status === "VERIFIED" ? "success" : "warning"}>
                        {t(
                          `verification.${user.profile_status ?? "UNVERIFIED"}` as
                            | "verification.UNVERIFIED"
                            | "verification.PENDING"
                            | "verification.VERIFIED"
                            | "verification.REJECTED"
                            | "verification.SUSPENDED",
                        )}
                      </Badge>
                    </div>
                    <Link to="/account" role="menuitem">
                      <UserRound size={16} /> {t("nav.account")}
                    </Link>
                    <Link to="/account/orders" role="menuitem">
                      <Package size={16} /> {t("nav.orders")}
                    </Link>
                    <Link to="/account/notifications" role="menuitem">
                      <Bell size={16} /> {t("nav.notifications")}
                      {unread > 0 && <span className="menu-count">{formatNumber(unread, "en-US")}</span>}
                    </Link>
                    <Link to="/seller" role="menuitem">
                      <Store size={16} /> {t("nav.sell")}
                      {!isVerified && <span className="menu-hint">!</span>}
                    </Link>
                    {isAdmin && (
                      <Link to="/admin" role="menuitem">
                        <LayoutDashboard size={16} /> {t("nav.admin")}
                      </Link>
                    )}
                    <button type="button" role="menuitem" onClick={onSignOut}>
                      <LogOut size={16} /> {t("nav.logout")}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link to="/auth" className="btn btn-primary btn-sm header-login">
                <LogIn size={15} />
                {t("nav.login")}
              </Link>
            )}

            <IconButton
              label={t("nav.menu")}
              className="mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={20} />
            </IconButton>
          </div>
        </div>
      </header>

      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />

      {mobileOpen && (
        <MobileDrawer
          onClose={() => setMobileOpen(false)}
          onSearch={() => {
            setMobileOpen(false);
            setSearchOpen(true);
          }}
        />
      )}

      <MobileDock onSearch={() => setSearchOpen(true)} />
    </>
  );
}

function MobileDrawer({ onClose, onSearch }: { onClose: () => void; onSearch: () => void }) {
  const { t, lang, toggleLang } = useI18n();
  const { palette, togglePalette, mode, toggleMode } = useTheme();
  const { user, isAdmin, signOut } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return createPortal(
    <div className="mobile-drawer-layer">
      <button
        type="button"
        className="drawer-backdrop"
        aria-label={t("nav.close")}
        onClick={onClose}
      />
      <aside className="mobile-drawer" aria-label={t("nav.menu")}>
        <div className="drawer-head">
          <Link to="/" className="brand" onClick={onClose}>
            <BrandMark />
            <span className="brand-word">
              Campus<span>Book</span>
            </span>
          </Link>
          <IconButton label={t("nav.close")} onClick={onClose}>
            <X size={20} />
          </IconButton>
        </div>
        <button type="button" className="drawer-search" onClick={onSearch}>
          <Search size={17} />
          {t("nav.searchPlaceholder")}
        </button>
        <nav className="drawer-nav">
          <Link to="/" onClick={onClose}>
            <House size={18} /> {t("nav.home")}
          </Link>
          <Link to="/catalog" onClick={onClose}>
            <BookOpen size={18} /> {t("nav.catalog")}
          </Link>
          <Link to="/discover" onClick={onClose}>
            <Sparkles size={18} /> {t("nav.discover")}
          </Link>
          <Link to="/account/book-requests" onClick={onClose}>
            <Package size={18} /> {t("nav.sourcing")}
          </Link>
          <Link to="/seller" onClick={onClose}>
            <PlusCircle size={18} /> {t("nav.sell")}
          </Link>
          <Link to="/about" onClick={onClose}>
            <ShieldCheck size={18} /> {t("nav.about")}
          </Link>
          <Link to="/support" onClick={onClose}>
            <Bell size={18} /> {t("nav.support")}
          </Link>
          {isAdmin && (
            <Link to="/admin" onClick={onClose}>
              <LayoutDashboard size={18} /> {t("nav.admin")}
            </Link>
          )}
        </nav>
        <div className="drawer-tools">
          <button type="button" onClick={toggleLang}>
            <Globe2 size={17} />
            <span>{lang === "fa" ? t("lang.en") : t("lang.fa")}</span>
          </button>
          <button
            type="button"
            onClick={toggleMode}
            aria-pressed={mode === "light"}
            className="drawer-mode"
          >
            <BookModeIcon open={mode === "light"} />
            <span>{mode === "light" ? t("mode.dark") : t("mode.light")}</span>
          </button>
          <button type="button" onClick={togglePalette}>
            <Palette size={17} />
            <span>{palette === "arctic" ? t("palette.emerald") : t("palette.arctic")}</span>
          </button>
        </div>
        <div className="drawer-foot">
          {user ? (
            <>
              <Link to="/account" onClick={onClose} className="btn btn-secondary btn-block">
                <UserRound size={16} /> {t("nav.account")}
              </Link>
              <button
                type="button"
                className="btn btn-ghost btn-block"
                onClick={async () => {
                  await signOut();
                  onClose();
                  navigate("/");
                }}
              >
                <LogOut size={16} /> {t("nav.logout")}
              </button>
            </>
          ) : (
            <Link to="/auth" onClick={onClose} className="btn btn-primary btn-block">
              <LogIn size={16} /> {t("nav.login")}
            </Link>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  );
}

function MobileDock({ onSearch }: { onSearch: () => void }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const cart = useCart();
  const location = useLocation();
  const active = (path: string) =>
    path === "/" ? location.pathname === "/" : location.pathname.startsWith(path);
  return (
    <nav className="mobile-dock" aria-label={t("nav.menu")}>
      <NavLink to="/" end className={() => `dock-link ${active("/") ? "active" : ""}`}>
        <House size={19} />
        <span>{t("nav.home")}</span>
      </NavLink>
      <button type="button" className="dock-link" onClick={onSearch}>
        <Search size={19} />
        <span>{t("nav.search")}</span>
      </button>
      <NavLink to="/cart" className={() => `dock-link ${active("/cart") ? "active" : ""}`}>
        <span className="dock-icon-wrap">
          <ShoppingBag size={19} />
          {cart.count > 0 && <span className="dock-count">{cart.count}</span>}
        </span>
        <span>{t("nav.cart")}</span>
      </NavLink>
      <NavLink
        to={user ? "/account" : "/auth"}
        className={() => `dock-link ${active("/account") ? "active" : ""}`}
      >
        <UserRound size={19} />
        <span>{user ? t("nav.account") : t("nav.login")}</span>
      </NavLink>
    </nav>
  );
}

export function Footer() {
  const { t, lang, toggleLang } = useI18n();
  const { palette, setPalette, mode, toggleMode } = useTheme();
  const year = new Date().getFullYear();
  const top = useCallback(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);
  return (
    <footer className="site-footer">
      <div className="footer-orbits" aria-hidden="true">
        <span />
        <span />
      </div>
      <div className="footer-inner">
        <div className="footer-brand">
          <Link to="/" className="brand" aria-label={t("app.name")}>
            <BrandMark />
            <span className="brand-word">
              Campus<span>Book</span>
            </span>
          </Link>
          <p>{t("app.tagline")} — {t("footer.rights")}</p>
          <div className="footer-palettes">
            <button
              type="button"
              className={palette === "arctic" ? "active" : ""}
              onClick={() => setPalette("arctic")}
            >
              <Snowflake size={14} /> {t("palette.arctic")}
            </button>
            <button
              type="button"
              className={palette === "emerald" ? "active" : ""}
              onClick={() => setPalette("emerald")}
            >
              <Gem size={14} /> {t("palette.emerald")}
            </button>
            <button
              type="button"
              className={mode === "light" ? "active" : ""}
              onClick={toggleMode}
              aria-pressed={mode === "light"}
            >
              <BookModeIcon open={mode === "light"} />
              {mode === "light" ? t("mode.light") : t("mode.dark")}
            </button>
          </div>
          <button type="button" className="footer-lang" onClick={toggleLang}>
            <Globe2 size={14} /> {lang === "fa" ? "English" : "فارسی"}
          </button>
        </div>
        <div className="footer-columns">
          <div>
            <h3>{t("footer.explore")}</h3>
            <Link to="/catalog">{t("nav.catalog")}</Link>
            <Link to="/discover">{t("nav.discover")}</Link>
            <Link to="/search">{t("nav.search")}</Link>
            <Link to="/account/book-requests">{t("nav.sourcing")}</Link>
          </div>
          <div>
            <h3>{t("footer.account")}</h3>
            <Link to="/account">{t("nav.account")}</Link>
            <Link to="/account/orders">{t("nav.orders")}</Link>
            <Link to="/account/notifications">{t("nav.notifications")}</Link>
            <Link to="/seller">{t("nav.sell")}</Link>
          </div>
          <div>
            <h3>{t("footer.trust")}</h3>
            <Link to="/about">{t("nav.about")}</Link>
            <Link to="/support">{t("nav.support")}</Link>
            <Link to="/community/chat">{t("footer.unavailable")}</Link>
            <Link to="/account/wishlist">{t("wishlist.unavailableTitle")}</Link>
          </div>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© {year} CampusBook</span>
        <span>{t("footer.rights")}</span>
        <button type="button" onClick={top} className="footer-top">
          ↑
        </button>
      </div>
    </footer>
  );
}

export function ScrollToTop() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [pathname, search]);
  return null;
}

export function Layout({ children }: { children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        {t("common.skipToContent")}
      </a>
      <Header />
      <main id="main" className="site-main">
        {children ?? <Outlet />}
      </main>
      <Footer />
    </div>
  );
}

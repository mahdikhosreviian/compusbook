import { NavLink } from "react-router-dom";
import { useI18n } from "../i18n/I18nContext";
import { useNotifications } from "../context/NotificationsContext";
import { useWishlist } from "../context/WishlistContext";
import {
  IconBook,
  IconHeart,
  IconPackage,
  IconSearch,
  IconUser,
} from "./Icons";
import { cx } from "../lib/cx";

export default function MobileNav() {
  const { t } = useI18n();
  const wishlist = useWishlist();
  const { unread } = useNotifications();
  const wishlistCount = wishlist.books.length + wishlist.listings.length;

  const itemClass = ({ isActive }: { isActive: boolean }) =>
    cx("bottom-nav__item", isActive && "is-active");

  return (
    <nav className="bottom-nav" aria-label={t("nav.mobile")}>
      <div className="bottom-nav__inner">
        <NavLink to="/" end className={itemClass}>
          <IconBook />
          <span>{t("common.home")}</span>
        </NavLink>
        <NavLink to="/search" className={itemClass}>
          <IconSearch />
          <span>{t("common.searchShort")}</span>
        </NavLink>
        <NavLink to="/orders" className={itemClass}>
          <IconPackage />
          <span>{t("common.orders")}</span>
        </NavLink>
        <NavLink to="/wishlist" className={itemClass}>
          <IconHeart />
          <span>{t("common.wishlist")}</span>
          {wishlistCount > 0 ? (
            <span className="bottom-nav__badge">{wishlistCount > 9 ? "9+" : wishlistCount}</span>
          ) : null}
        </NavLink>
        <NavLink to="/account" className={itemClass}>
          <IconUser />
          <span>{t("common.account")}</span>
          {unread > 0 ? (
            <span className="bottom-nav__badge">{unread > 9 ? "9+" : unread}</span>
          ) : null}
        </NavLink>
      </div>
    </nav>
  );
}

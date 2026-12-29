import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { EmptyState, PageLoader } from "../ui/States";
import { useI18n } from "../../i18n/I18nContext";

export function RequireAuth({ children }: { children: ReactNode }) {
  const { status, isAuthenticated } = useAuth();
  const location = useLocation();
  if (status === "loading") return <PageLoader />;
  if (!isAuthenticated) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/auth?next=${next}`} replace />;
  }
  return <>{children}</>;
}

export function RequireStaff({ children }: { children: ReactNode }) {
  const { status, isAuthenticated, isStaff } = useAuth();
  const { t } = useI18n();
  if (status === "loading") return <PageLoader />;
  if (!isAuthenticated) return <Navigate to="/auth?next=/admin" replace />;
  if (!isStaff) {
    return (
      <div className="container page">
        <EmptyState
          title={t("error.forbidden")}
          text={t("admin.subtitle")}
          action={
            <Link to="/" className="btn btn--secondary btn--md">
              {t("common.home")}
            </Link>
          }
        />
      </div>
    );
  }
  return <>{children}</>;
}

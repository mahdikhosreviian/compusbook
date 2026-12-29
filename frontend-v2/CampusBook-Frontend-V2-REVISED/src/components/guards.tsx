import { useLocation, Link } from "react-router-dom";
import { LockKeyhole, ShieldAlert } from "lucide-react";
import { useAuth } from "../lib/auth";
import { useI18n } from "../lib/i18n";
import { Button, LoadingState } from "./ui";
import type { ReactNode } from "react";

function AccessPanel({
  title,
  body,
  action,
  icon,
}: {
  title: string;
  body: string;
  action: ReactNode;
  icon: ReactNode;
}) {
  return (
    <div className="access-page">
      <div className="access-panel">
        <span className="access-icon">{icon}</span>
        <span className="eyebrow">CampusBook</span>
        <h1>{title}</h1>
        <p>{body}</p>
        {action}
      </div>
    </div>
  );
}

export function RequireAuth({ children, admin = false }: { children: ReactNode; admin?: boolean }) {
  const { user, ready, isAdmin } = useAuth();
  const { t } = useI18n();
  const location = useLocation();

  if (!ready) {
    return (
      <div className="container narrow">
        <LoadingState rows={2} />
      </div>
    );
  }

  if (!user) {
    return (
      <AccessPanel
        icon={<LockKeyhole size={26} />}
        title={t("state.unauthorizedTitle")}
        body={t("state.unauthorizedBody")}
        action={
          <Link
            to="/auth"
            state={{ from: `${location.pathname}${location.search}` }}
            className="btn btn-primary"
          >
            {t("nav.login")}
          </Link>
        }
      />
    );
  }

  if (admin && !isAdmin) {
    return (
      <AccessPanel
        icon={<ShieldAlert size={26} />}
        title={t("state.forbiddenTitle")}
        body={t("state.forbiddenBody")}
        action={
          <Button variant="secondary" onClick={() => window.history.back()}>
            {t("action.previous")}
          </Button>
        }
      />
    );
  }

  return <>{children}</>;
}

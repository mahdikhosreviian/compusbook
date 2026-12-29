import { useEffect, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { authApi } from "../api/endpoints";
import type { StudentProfile } from "../api/types";
import { useApiResource } from "../hooks/useApiResource";
import { usePageMeta } from "../hooks/useUtilities";
import { useI18n } from "../i18n/I18nContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { errorFields, errorText, fieldError } from "../lib/errors";
import { initials } from "../lib/format";
import { TextField } from "../components/ui/Field";
import { Button } from "../components/ui/Button";
import { Badge, StudentVerifiedBadge } from "../components/ui/Badge";
import { InlineNotice, PageLoader } from "../components/ui/States";
import { Modal } from "../components/ui/Modal";
import {
  IconBell,
  IconBook,
  IconHeart,
  IconLogout,
  IconPackage,
  IconSettings,
  IconShield,
  IconUser,
  IconWallet,
} from "../components/Icons";
import type { StudentVerificationStatus } from "../api/types";

function statusKey(status: StudentVerificationStatus | null): string {
  switch (status) {
    case "VERIFIED":
      return "verification.verified";
    case "PENDING":
      return "verification.pending";
    case "REJECTED":
      return "verification.rejected";
    case "SUSPENDED":
      return "verification.suspended";
    default:
      return "verification.unverified";
  }
}

function statusTone(status: StudentVerificationStatus | null) {
  switch (status) {
    case "VERIFIED":
      return "success" as const;
    case "PENDING":
      return "warning" as const;
    case "REJECTED":
      return "danger" as const;
    default:
      return "muted" as const;
  }
}

export default function AccountPage() {
  const { t, formatDate } = useI18n();
  const { user, isStaff, refreshUser, logout, changePassword } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  usePageMeta(t("account.title"), t("account.profileHint"));

  const student = useApiResource<StudentProfile | null>(
    async () => {
      try {
        return await authApi.studentMe();
      } catch {
        return null;
      }
    },
    [],
    Boolean(user),
  );

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [studentNumber, setStudentNumber] = useState("");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});
  const [passwordGeneral, setPasswordGeneral] = useState<string | null>(null);
  const [logoutOpen, setLogoutOpen] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name ?? "");
      setEmail(user.email ?? "");
    }
  }, [user]);

  useEffect(() => {
    if (student.data) {
      setFullName(student.data.full_name || user?.full_name || "");
      setStudentNumber(student.data.student_number ?? "");
    }
  }, [student.data, user?.full_name]);

  const save = async () => {    if (!user) return;
    setSaving(true);
    setErrors({});
    setGeneral(null);
    try {
      await authApi.updateMe({ full_name: fullName.trim(), email: email.trim() });
      if (student.data) {
        await authApi.updateStudentMe({
          full_name: fullName.trim(),
          student_number: studentNumber.trim(),
        });
      }
      await refreshUser();
      student.reload();
      showToast({ message: t("account.profileSaved"), type: "success" });
    } catch (error) {
      setErrors(errorFields(error));
      setGeneral(errorText(error, t));
    } finally {
      setSaving(false);
    }
  };

  const savePassword = async () => {
    setPasswordGeneral(null);
    setPasswordErrors({});
    if (newPassword !== confirmNewPassword) {
      setPasswordErrors({ new_password_confirm: t("error.passwordMismatch") });
      return;
    }
    if (newPassword.length < 8) {
      setPasswordErrors({ new_password: t("auth.passwordHint") });
      return;
    }
    setPasswordSaving(true);
    try {
      await changePassword(currentPassword, newPassword, confirmNewPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      showToast({ message: t("auth.passwordChanged"), type: "success" });
    } catch (error) {
      setPasswordErrors(errorFields(error));
      setPasswordGeneral(errorText(error, t));
    } finally {
      setPasswordSaving(false);
    }
  };

  if (!user) return <div className="container page"><PageLoader /></div>;

  const profile = student.data;
  const status = profile?.verification_status ?? user.profile_status;

  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__copy">
          <span className="eyebrow">{t("common.account")}</span>
          <h1>{t("account.title")}</h1>
          <p>{t("account.profileHint")}</p>
        </div>
        <div className="page-head__actions">
          <Link className="btn btn--secondary btn--sm" to="/orders">
            <IconPackage size={15} /> {t("common.orders")}
          </Link>
          {isStaff ? (
            <Link className="btn btn--secondary btn--sm" to="/admin">
              <IconSettings size={15} /> {t("account.admin")}
            </Link>
          ) : null}
        </div>
      </div>

      <div className="account-layout">
        <nav className="account-nav" aria-label={t("account.menu")}>
          <div className="account-nav__user">
            <span className="brand__mark" style={{ width: 40, height: 40, marginBottom: 8 }}>
              <span style={{ fontWeight: 800, fontSize: 14 }}>{initials(user.full_name || user.phone)}</span>
            </span>
            <span className="account-nav__name">{user.full_name || user.phone}</span>
            <span className="account-nav__status">{t(statusKey(status))}</span>
          </div>
          <NavLink to="/account" end>
            <IconUser size={16} /> {t("account.profile")}
          </NavLink>
          <NavLink to="/orders">
            <IconPackage size={16} /> {t("common.orders")}
          </NavLink>
          <NavLink to="/wishlist">
            <IconHeart size={16} /> {t("common.wishlist")}
          </NavLink>
          <NavLink to="/requests">
            <IconBook size={16} /> {t("account.requests")}
          </NavLink>
          <NavLink to="/verification">
            <IconShield size={16} /> {t("account.verification")}
          </NavLink>
          <NavLink to="/sell">
            <IconWallet size={16} /> {t("account.seller")}
          </NavLink>
          <NavLink to="/notifications">
            <IconBell size={16} /> {t("common.notifications")}
          </NavLink>
          <button type="button" className="is-danger" onClick={() => setLogoutOpen(true)}>
            <IconLogout size={16} /> {t("common.logout")}
          </button>
        </nav>

        <div className="account-panel">
          <section className="account-card">
            <div className="row row--between mb-2">
              <div>
                <h2>{t("account.overview")}</h2>
                <p>{t("account.memberSince", { date: formatDate(user.date_joined) })}</p>
              </div>
              <StudentVerifiedBadge verified={status === "VERIFIED"} />
            </div>
            <div className={`status-strip status-strip--${status === "VERIFIED" ? "verified" : status === "PENDING" ? "pending" : status === "REJECTED" ? "rejected" : "default"}`}>
              <IconShield size={18} />
              <div>
                <strong>{t("account.verificationStatus")}: {t(statusKey(status))}</strong>
                <div>
                  {profile?.verified_at
                    ? t("account.verifiedAt", { date: formatDate(profile.verified_at) })
                    : status === "REJECTED"
                      ? t("account.rejectionReason", { reason: profile?.rejection_reason || t("common.notAvailable") })
                      : t("verification.pendingHint")}
                </div>
              </div>
            </div>
            <div className="account-quick mt-2">
              <Link to="/orders">
                <span className="account-quick__icon"><IconPackage size={16} /></span>
                {t("account.ordersLink")}
              </Link>
              <Link to="/wishlist">
                <span className="account-quick__icon"><IconHeart size={16} /></span>
                {t("account.wishlistLink")}
              </Link>
              <Link to="/requests">
                <span className="account-quick__icon"><IconBook size={16} /></span>
                {t("account.requestsLink")}
              </Link>
              <Link to="/verification">
                <span className="account-quick__icon"><IconShield size={16} /></span>
                {t("account.verificationLink")}
              </Link>
              <Link to="/sell">
                <span className="account-quick__icon"><IconWallet size={16} /></span>
                {t("account.sellerLink")}
              </Link>
              <Link to="/support">
                <span className="account-quick__icon"><IconBell size={16} /></span>
                {t("account.supportLink")}
              </Link>
            </div>
          </section>

          <section className="account-card">
            <h2>{t("account.profile")}</h2>
            <p>{t("account.profileHint")}</p>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <div className="profile-grid">
                <TextField
                  label={t("auth.fullName")}
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  error={fieldError(errors, "full_name", t)}
                  required
                />
                <TextField
                  label={t("auth.phone")}
                  value={user.phone}
                  inputDir="ltr"
                  readOnly
                  hint={t("auth.otpPurpose")}
                />
                <TextField
                  label={t("auth.email")}
                  type="email"
                  inputDir="ltr"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  error={fieldError(errors, "email", t)}
                />
                <TextField
                  label={t("account.studentNumber")}
                  inputDir="ltr"
                  value={studentNumber}
                  onChange={(event) => setStudentNumber(event.target.value)}
                  error={fieldError(errors, "student_number", t)}
                  disabled={!profile}
                  hint={!profile ? t("account.noStudentProfile") : undefined}
                />
              </div>
              {general ? <InlineNotice tone="danger" className="mt-2">{general}</InlineNotice> : null}
              <div className="form-actions">
                <Button type="submit" loading={saving}>
                  {saving ? t("common.saving") : t("account.saveProfile")}
                </Button>
              </div>
            </form>
          </section>

          <section className="account-card">
            <h2>{t("account.security")}</h2>
            <p>{t("account.passwordHint")}</p>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void savePassword();
              }}
            >
              <div className="profile-grid">
                <TextField
                  label={t("auth.currentPassword")}
                  type="password"
                  inputDir="ltr"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  error={fieldError(passwordErrors, "current_password", t)}
                  required
                />
                <TextField
                  label={t("auth.newPassword")}
                  type="password"
                  inputDir="ltr"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  error={fieldError(passwordErrors, "new_password", t)}
                  hint={t("account.newPasswordHint")}
                  required
                />
                <TextField
                  label={t("auth.passwordConfirm")}
                  type="password"
                  inputDir="ltr"
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(event) => setConfirmNewPassword(event.target.value)}
                  error={fieldError(passwordErrors, "new_password_confirm", t)}
                  required
                />
              </div>
              {passwordGeneral ? (
                <InlineNotice tone="danger" className="mt-2">
                  {passwordGeneral}
                </InlineNotice>
              ) : null}
              <div className="form-actions">
                <Button type="submit" variant="secondary" loading={passwordSaving}>
                  {passwordSaving ? t("common.saving") : t("account.passwordChange")}
                </Button>
              </div>
            </form>
          </section>

          <section className="account-card">
            <h2>{t("account.studentInfo")}</h2>
            {profile ? (
              <div className="info-list">
                <div className="info-list__row">
                  <dt>{t("auth.university")}</dt>
                  <dd>{profile.university?.name ?? t("common.notAvailable")}</dd>
                </div>
                <div className="info-list__row">
                  <dt>{t("account.universityLocked")}</dt>
                  <dd>{profile.university?.city ?? t("common.notAvailable")}</dd>
                </div>
                <div className="info-list__row">
                  <dt>{t("account.verificationStatus")}</dt>
                  <dd><Badge tone={statusTone(profile.verification_status)}>{t(statusKey(profile.verification_status))}</Badge></dd>
                </div>
                <div className="info-list__row">
                  <dt>{t("account.memberSince", { date: "" }).replace("{date}", "").trim()}</dt>
                  <dd>{formatDate(profile.created_at)}</dd>
                </div>
              </div>
            ) : (
              <InlineNotice tone="info">{t("account.noStudentProfile")}</InlineNotice>
            )}
          </section>

          <section className="account-card">
            <h2>{t("account.unavailableTitle")}</h2>
            <div className="stack">
              <InlineNotice tone="warning" title={t("account.notificationsPref")}>
                {t("account.notificationsPrefMissing")}
              </InlineNotice>
              <InlineNotice tone="warning" title={t("account.chats")}>
                {t("account.unavailableChats")}
              </InlineNotice>
              <InlineNotice tone="warning" title={t("account.deleteAccount")}>
                {t("account.deleteMissing")}
              </InlineNotice>
            </div>
          </section>
        </div>
      </div>

      <Modal
        open={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        title={t("account.logoutConfirm")}
        description={t("account.logoutHint")}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setLogoutOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                void logout().then(() => navigate("/"));
              }}
            >
              {t("common.logout")}
            </Button>
          </>
        }
      >
        <p className="small muted">{t("auth.terms")}</p>
      </Modal>
    </div>
  );
}

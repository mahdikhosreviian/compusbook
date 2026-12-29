import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  ArrowUpRight,
  BadgeCheck,
  Bell,
  BookOpenCheck,
  CheckCircle2,
  CircleAlert,
  Clock3,
  FileUp,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  MessageSquareOff,
  Package,
  ReceiptText,
  ShieldCheck,
  ShieldQuestion,
  Sparkles,
  Store,
  UserRound,
  UserRoundCheck,
} from "lucide-react";
import { ApiError } from "../api/client";
import { tokenStore } from "../api/client";
import { authApi, notificationsApi } from "../api/endpoints";
import type { Notification } from "../api/types";
import { useAuth } from "../lib/auth";
import { useI18n } from "../lib/i18n";
import { useToast } from "../lib/toast";
import { useAsync, useDocumentTitle } from "../lib/useAsync";
import { formatDateTime, formatRelative, formatVerification } from "../lib/format";
import {
  Badge,
  Button,
  DataRow,
  EmptyState,
  ErrorState,
  InlineNote,
  LoadingState,
  PageHeader,
  Pagination,
  TextAreaField,
  TextField,
  fieldError,
} from "../components/ui";

export function AccountNav({ active }: { active: string }) {
  const { t, lang } = useI18n();
  const items = [
    { id: "overview", to: "/account", label: t("nav.account"), icon: <UserRound size={16} /> },
    { id: "orders", to: "/account/orders", label: t("nav.orders"), icon: <Package size={16} /> },
    {
      id: "notifications",
      to: "/account/notifications",
      label: t("nav.notifications"),
      icon: <Bell size={16} />,
    },
    {
      id: "verification",
      to: "/account/verification",
      label: lang === "fa" ? "تأیید دانشجویی" : "Student verification",
      icon: <ShieldCheck size={16} />,
    },
    {
      id: "sourcing",
      to: "/account/book-requests",
      label: t("nav.sourcing"),
      icon: <BookOpenCheck size={16} />,
    },
    {
      id: "seller",
      to: "/seller",
      label: t("nav.sell"),
      icon: <Store size={16} />,
    },
  ];
  return (
    <nav className="account-nav" aria-label={t("nav.account")}>
      {items.map((item) => (
        <NavLink
          key={item.id}
          to={item.to}
          end={item.to === "/account"}
          className={`account-nav-link ${active === item.id ? "active" : ""}`}
        >
          {item.icon}
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function AccountLayout({ active, children }: { active: string; children: ReactNode }) {
  return (
    <div className="route-view container account-page">
      <div className="account-layout">
        <aside className="account-rail">
          <AccountNav active={active} />
          <div className="account-rail-note">
            <LockKeyhole size={16} />
            <p>
              Session and wishlist management are not exposed by the current API.
            </p>
            <Link to="/account/sessions" className="text-link">
              Details <ArrowUpRight size={13} />
            </Link>
          </div>
        </aside>
        <section className="account-main">{children}</section>
      </div>
    </div>
  );
}

export function AccountPage() {
  const { t, lang, locale } = useI18n();
  const { user, reloadUser, signOut } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState<ApiError | null>(null);
  const [studentNumber, setStudentNumber] = useState("");
  const [studentName, setStudentName] = useState("");
  const [studentBusy, setStudentBusy] = useState(false);
  const [studentError, setStudentError] = useState<ApiError | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<ApiError | null>(null);

  useDocumentTitle(t("nav.account"));

  const studentState = useAsync(() => authApi.studentMe(), []);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
      setEmail(user.email ?? "");
    }
  }, [user]);

  useEffect(() => {
    if (studentState.data) {
      setStudentNumber(studentState.data.student_number ?? "");
      setStudentName(studentState.data.full_name ?? "");
    }
  }, [studentState.data]);

  const copy = {
    fa: {
      eyebrow: "فضای شخصی",
      title: "حساب من",
      lede: "اطلاعات حساب، وضعیت تأیید و مسیرهای واقعی پیگیری در یک نگاه.",
      profile: "مشخصات حساب",
      profileBody: "نام و ایمیل از endpoint حساب کاربری خوانده و ذخیره می‌شود.",
      student: "پروفایل دانشجویی",
      studentBody: "شماره دانشجویی و دانشگاه از پروفایل دانشجویی می‌آید. تغییر دانشگاه در این نسخه API ندارد.",
      password: "تغییر رمز عبور",
      passwordBody: "پس از تغییر رمز، توکن‌های قبلی در سرور باطل می‌شوند و نشست جدید ذخیره می‌شود.",
      current: "رمز فعلی",
      next: "رمز جدید",
      confirm: "تکرار رمز جدید",
      saveProfile: "ذخیرهٔ مشخصات",
      saveStudent: "ذخیرهٔ پروفایل",
      changePassword: "تغییر رمز",
      saved: "ذخیره شد",
      passwordChanged: "رمز تغییر کرد و نشست تازه ذخیره شد.",
      verified: "دانشجوی تأییدشده",
      verifiedBody: "حساب شما برای انتشار آگهی مجاز است.",
      notVerified: "تأیید دانشجویی کامل نشده",
      notVerifiedBody: "برای انتشار آگهی، مدرک دانشجویی را در صفحهٔ تأیید بارگذاری کنید.",
      verifyCta: "رفتن به تأیید",
      noStudent: "این حساب پروفایل دانشجویی ندارد (مثلاً حساب مدیریت).",
      quick: "میان‌برها",
      orderHistory: "سفارش‌ها",
      orderHistoryBody: "خریدها و سفارش‌های فروش، با وضعیت واقعی سرور.",
      notifications: "اعلان‌ها",
      notificationsBody: "اعلان‌های سفارش، پرداخت، تأیید و امنیت.",
      seller: "میز فروشنده",
      sellerBody: "آگهی‌ها، سفارش‌های ورودی و تسویه.",
      sourcing: "درخواست تأمین",
      sourcingBody: "درخواست کتاب ناموجود و پیشنهادهای تأمین.",
      sessions: "نشست‌های فعال",
      sessionsBody: "فهرست و ابطال تک‌تک نشست‌ها در API نیست؛ خروج از حساب توکن فعلی را باطل می‌کند.",
      logout: "خروج از حساب",
      joined: "تاریخ عضویت",
      phone: "شماره موبایل",
      phoneVerified: "شماره تأیید شده",
      role: "نقش",
      admin: "مدیر",
      roleStudent: "دانشجو",
      unavailable: "قابلیت بدون API",
    },
    en: {
      eyebrow: "Personal space",
      title: "My account",
      lede: "Account details, verification state and real follow-up paths at a glance.",
      profile: "Account details",
      profileBody: "Name and email are read from and saved to the user account endpoint.",
      student: "Student profile",
      studentBody: "Student number and university come from the student profile. Changing the university has no API in this build.",
      password: "Change password",
      passwordBody: "Changing your password revokes previous tokens on the server and stores a new session.",
      current: "Current password",
      next: "New password",
      confirm: "Confirm new password",
      saveProfile: "Save details",
      saveStudent: "Save profile",
      changePassword: "Change password",
      saved: "Saved",
      passwordChanged: "Password changed and a fresh session stored.",
      verified: "Verified student",
      verifiedBody: "Your account may publish listings.",
      notVerified: "Student verification is incomplete",
      notVerifiedBody: "Upload your student document on the verification page to publish listings.",
      verifyCta: "Go to verification",
      noStudent: "This account has no student profile (for example, an admin account).",
      quick: "Shortcuts",
      orderHistory: "Orders",
      orderHistoryBody: "Purchases and sales with the real server status.",
      notifications: "Notifications",
      notificationsBody: "Order, payment, verification and security notifications.",
      seller: "Seller desk",
      sellerBody: "Listings, incoming orders and payouts.",
      sourcing: "Book sourcing",
      sourcingBody: "Missing-book requests and sourcing offers.",
      sessions: "Active sessions",
      sessionsBody: "Listing and revoking individual sessions is not in the API; signing out revokes the current token.",
      logout: "Sign out",
      joined: "Joined",
      phone: "Mobile number",
      phoneVerified: "Phone verified",
      role: "Role",
      admin: "Admin",
      roleStudent: "Student",
      unavailable: "Capability without an API",
    },
  }[lang];

  if (!user) return null;

  const saveProfile = async () => {
    setProfileBusy(true);
    setProfileError(null);
    try {
      await authApi.updateMe({ full_name: fullName.trim(), email: email.trim() });
      await reloadUser();
      toast.push(copy.saved, "success");
    } catch (caught) {
      setProfileError(caught instanceof ApiError ? caught : new ApiError(t("state.errorBody")));
    } finally {
      setProfileBusy(false);
    }
  };

  const saveStudent = async () => {
    setStudentBusy(true);
    setStudentError(null);
    try {
      await authApi.updateStudentMe({
        full_name: studentName.trim(),
        student_number: studentNumber.trim(),
      });
      studentState.reload();
      toast.push(copy.saved, "success");
    } catch (caught) {
      setStudentError(caught instanceof ApiError ? caught : new ApiError(t("state.errorBody")));
    } finally {
      setStudentBusy(false);
    }
  };

  const changePassword = async () => {
    setPasswordBusy(true);
    setPasswordError(null);
    try {
      const result = await authApi.changePassword(currentPassword, newPassword, confirmPassword);
      tokenStore.set(result.access, result.refresh);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.push(copy.passwordChanged, "success");
    } catch (caught) {
      setPasswordError(caught instanceof ApiError ? caught : new ApiError(t("state.errorBody")));
    } finally {
      setPasswordBusy(false);
    }
  };

  return (
    <AccountLayout active="overview">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />

      <section className="account-identity">
        <div className="identity-avatar">{user.full_name.slice(0, 1) || "C"}</div>
        <div className="identity-copy">
          <h2>{user.full_name}</h2>
          <div className="identity-meta">
            <span dir="ltr">{user.phone}</span>
            <Badge tone={user.is_phone_verified ? "success" : "warning"} dot>
              {user.is_phone_verified ? copy.phoneVerified : t("auth.phoneUnverified")}
            </Badge>
            <Badge tone={user.is_staff ? "info" : "neutral"}>
              {user.is_staff ? copy.admin : copy.roleStudent}
            </Badge>
          </div>
          <p>
            {copy.joined}: {formatDateTime(user.date_joined, locale)}
          </p>
        </div>
        <div className="identity-actions">
          <Button variant="secondary" size="sm" onClick={() => void signOut().then(() => navigate("/"))}>
            {copy.logout}
          </Button>
        </div>
      </section>

      <section className={`verification-banner ${user.profile_status === "VERIFIED" ? "ok" : "warn"}`}>
        <span className="verification-banner-icon">
          {user.profile_status === "VERIFIED" ? <BadgeCheck size={24} /> : <ShieldQuestion size={24} />}
        </span>
        <div>
          <h2>{user.profile_status === "VERIFIED" ? copy.verified : copy.notVerified}</h2>
          <p>{user.profile_status === "VERIFIED" ? copy.verifiedBody : copy.notVerifiedBody}</p>
        </div>
        <div className="verification-banner-actions">
          <Badge tone={user.profile_status === "VERIFIED" ? "success" : "warning"}>
            {formatVerification(user.profile_status, t)}
          </Badge>
          {user.profile_status !== "VERIFIED" && (
            <Link to="/account/verification" className="btn btn-secondary btn-sm">
              {copy.verifyCta} <ArrowUpRight size={14} />
            </Link>
          )}
        </div>
      </section>

      <div className="account-quick-grid">
        <Link to="/account/orders" className="account-quick">
          <Package size={19} />
          <strong>{copy.orderHistory}</strong>
          <span>{copy.orderHistoryBody}</span>
        </Link>
        <Link to="/account/notifications" className="account-quick">
          <Bell size={19} />
          <strong>{copy.notifications}</strong>
          <span>{copy.notificationsBody}</span>
        </Link>
        <Link to="/seller" className="account-quick">
          <Store size={19} />
          <strong>{copy.seller}</strong>
          <span>{copy.sellerBody}</span>
        </Link>
        <Link to="/account/book-requests" className="account-quick">
          <BookOpenCheck size={19} />
          <strong>{copy.sourcing}</strong>
          <span>{copy.sourcingBody}</span>
        </Link>
      </div>

      <div className="account-forms">
        <section className="account-card">
          <div className="account-card-head">
            <UserRound size={18} />
            <div>
              <h2>{copy.profile}</h2>
              <p>{copy.profileBody}</p>
            </div>
          </div>
          <form
            className="stack-form"
            onSubmit={(event) => {
              event.preventDefault();
              void saveProfile();
            }}
          >
            <TextField
              label={t("auth.fullName")}
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              error={fieldError(profileError, "full_name")}
              required
            />
            <TextField
              label="Email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              error={fieldError(profileError, "email")}
              dir="ltr"
            />
            <TextField
              label={copy.phone}
              value={user.phone}
              readOnly
              disabled
              dir="ltr"
              hint={copy.phoneVerified}
            />
            {profileError && !profileError.details && (
              <InlineNote tone="danger">{profileError.message}</InlineNote>
            )}
            <Button type="submit" loading={profileBusy}>
              {copy.saveProfile}
            </Button>
          </form>
        </section>

        <section className="account-card">
          <div className="account-card-head">
            <BookOpenCheck size={18} />
            <div>
              <h2>{copy.student}</h2>
              <p>{copy.studentBody}</p>
            </div>
          </div>
          {studentState.loading ? (
            <LoadingState rows={2} compact />
          ) : studentState.error ? (
            <InlineNote tone="warn">{copy.noStudent}</InlineNote>
          ) : (
            <form
              className="stack-form"
              onSubmit={(event) => {
                event.preventDefault();
                void saveStudent();
              }}
            >
              <TextField
                label={t("auth.fullName")}
                value={studentName}
                onChange={(event) => setStudentName(event.target.value)}
                error={fieldError(studentError, "full_name")}
              />
              <TextField
                label={t("auth.studentNumber")}
                value={studentNumber}
                onChange={(event) => setStudentNumber(event.target.value)}
                error={fieldError(studentError, "student_number")}
                dir="ltr"
              />
              <DataRow label={t("auth.university")}>
                {studentState.data?.university?.name ?? t("state.none")}
              </DataRow>
              <DataRow label={t("common.language")}>
                {formatVerification(studentState.data?.verification_status, t)}
              </DataRow>
              {studentError && !studentError.details && (
                <InlineNote tone="danger">{studentError.message}</InlineNote>
              )}
              <Button type="submit" variant="secondary" loading={studentBusy}>
                {copy.saveStudent}
              </Button>
            </form>
          )}
        </section>

        <section className="account-card">
          <div className="account-card-head">
            <KeyRound size={18} />
            <div>
              <h2>{copy.password}</h2>
              <p>{copy.passwordBody}</p>
            </div>
          </div>
          <form
            className="stack-form"
            onSubmit={(event) => {
              event.preventDefault();
              void changePassword();
            }}
          >
            <TextField
              label={copy.current}
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              error={fieldError(passwordError, "current_password")}
              autoComplete="current-password"
              required
            />
            <TextField
              label={copy.next}
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              error={fieldError(passwordError, "new_password")}
              autoComplete="new-password"
              required
            />
            <TextField
              label={copy.confirm}
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              error={fieldError(passwordError, "new_password_confirm")}
              autoComplete="new-password"
              required
            />
            {passwordError && !passwordError.details && (
              <InlineNote tone="danger">{passwordError.message}</InlineNote>
            )}
            <Button type="submit" variant="secondary" loading={passwordBusy}>
              {copy.changePassword}
            </Button>
          </form>
        </section>

        <section className="account-card account-card-muted">
          <div className="account-card-head">
            <MessageSquareOff size={18} />
            <div>
              <h2>{copy.sessions}</h2>
              <p>{copy.sessionsBody}</p>
            </div>
          </div>
          <Link to="/account/sessions" className="text-link">
            {copy.unavailable} <ArrowUpRight size={14} />
          </Link>
        </section>
      </div>
    </AccountLayout>
  );
}

export function VerificationPage() {
  const { t, lang, locale } = useI18n();
  const { reloadUser, user } = useAuth();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  useDocumentTitle(lang === "fa" ? "تأیید دانشجویی" : "Student verification");

  const state = useAsync(() => authApi.verificationStatus(), []);

  const copy = {
    fa: {
      eyebrow: "هویت دانشجویی",
      title: "تأیید دانشجویی",
      lede: "برای انتشار آگهی، مدرک دانشجویی خود را بارگذاری کنید. وضعیت بررسی فقط از سرور خوانده می‌شود.",
      status: "وضعیت فعلی",
      latest: "آخرین درخواست",
      submitted: "زمان ارسال",
      reviewed: "زمان بررسی",
      note: "توضیح شما",
      adminNote: "پاسخ مدیریت",
      document: "مدرک پیوست",
      newRequest: "ارسال درخواست تأیید",
      newRequestBody: "فایل تصویر یا PDF کارت دانشجویی یا پذیرش را بارگذاری کنید. حداکثر اندازه را سرور تعیین می‌کند.",
      file: "فایل مدرک",
      noteLabel: "توضیح (اختیاری)",
      submit: "ارسال برای بررسی",
      uploading: "در حال ارسال…",
      pending: "درخواست شما در صف بررسی است. تا زمان تصمیم مدیریت، امکان ارسال درخواست تازه نیست.",
      verified: "شما دانشجوی تأییدشده هستید و می‌توانید آگهی منتشر کنید.",
      rejected: "درخواست قبلی رد شده است. می‌توانید با مدرک روشن‌تر دوباره ارسال کنید.",
      unverified: "هنوز درخواستی ارسال نشده است.",
      sellerCta: "رفتن به میز فروشنده",
      rulesTitle: "قواعد بررسی",
      rules: [
        "نام روی مدرک باید با نام حساب هم‌خوان باشد.",
        "فایل باید خوانا و متعلق به خود شما باشد.",
        "بررسی توسط مدیریت انجام می‌شود و نتیجه در همین صفحه و اعلان‌ها دیده می‌شود.",
        "در محیط توسعه، فایل‌ها در storage محلی ذخیره می‌شوند.",
      ],
      choose: "انتخاب فایل",
      noFile: "فایلی انتخاب نشده است",
      sent: "درخواست تأیید ارسال شد.",
      loginNote: "این صفحه فقط با حساب دانشجویی در دسترس است.",
    },
    en: {
      eyebrow: "Student identity",
      title: "Student verification",
      lede: "Upload your student document to publish listings. Review status is read from the server only.",
      status: "Current status",
      latest: "Latest request",
      submitted: "Submitted",
      reviewed: "Reviewed",
      note: "Your note",
      adminNote: "Admin response",
      document: "Attached document",
      newRequest: "Submit a verification request",
      newRequestBody: "Upload a photo or PDF of your student card or admission letter. The server enforces the maximum size.",
      file: "Document file",
      noteLabel: "Note (optional)",
      submit: "Submit for review",
      uploading: "Uploading…",
      pending: "Your request is queued for review. A new request cannot be submitted until the admin decides.",
      verified: "You are a verified student and may publish listings.",
      rejected: "The previous request was rejected. You may resubmit with a clearer document.",
      unverified: "No request has been submitted yet.",
      sellerCta: "Go to the seller desk",
      rulesTitle: "Review rules",
      rules: [
        "The name on the document must match the account name.",
        "The file must be legible and belong to you.",
        "An administrator reviews it; the outcome appears here and in notifications.",
        "In development, files are stored in local storage.",
      ],
      choose: "Choose file",
      noFile: "No file selected",
      sent: "Verification request submitted.",
      loginNote: "This page is available to student accounts only.",
    },
  }[lang];

  const status = state.data?.verification_status ?? user?.profile_status ?? "UNVERIFIED";
  const latest = state.data?.latest_request ?? null;
  const canSubmit = status === "UNVERIFIED" || status === "REJECTED";

  const submit = async () => {
    if (!file) {
      setError(new ApiError(lang === "fa" ? "فایل مدرک را انتخاب کنید." : "Choose a document file.", {}));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authApi.submitVerification(file, note.trim());
      toast.push(copy.sent, "success");
      setFile(null);
      setNote("");
      if (fileRef.current) fileRef.current.value = "";
      state.reload();
      await reloadUser();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught : new ApiError(t("state.errorBody")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AccountLayout active="verification">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />

      {state.loading ? (
        <LoadingState rows={4} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : (
        <>
          <section className={`verification-hero status-${status.toLowerCase()}`}>
            <div className="verification-hero-top">
              <span className="verification-hero-icon">
                {status === "VERIFIED" ? (
                  <BadgeCheck size={30} />
                ) : status === "PENDING" ? (
                  <Clock3 size={30} />
                ) : status === "REJECTED" ? (
                  <CircleAlert size={30} />
                ) : (
                  <ShieldQuestion size={30} />
                )}
              </span>
              <div>
                <span className="eyebrow">{copy.status}</span>
                <h2>{formatVerification(status, t)}</h2>
                <p>
                  {status === "VERIFIED"
                    ? copy.verified
                    : status === "PENDING"
                      ? copy.pending
                      : status === "REJECTED"
                        ? copy.rejected
                        : copy.unverified}
                </p>
              </div>
            </div>
            <div className="verification-steps">
              {["UNVERIFIED", "PENDING", "VERIFIED"].map((step, index) => {
                const order = ["UNVERIFIED", "PENDING", "VERIFIED"];
                const currentIndex =
                  status === "REJECTED" || status === "SUSPENDED"
                    ? 0
                    : order.indexOf(status);
                const done = index <= currentIndex;
                return (
                  <div key={step} className={`verification-step ${done ? "done" : ""}`}>
                    <span>{done ? <CheckCircle2 size={15} /> : index + 1}</span>
                    <strong>{formatVerification(step, t)}</strong>
                  </div>
                );
              })}
            </div>
          </section>

          {latest && (
            <section className="account-card">
              <div className="account-card-head">
                <ReceiptText size={18} />
                <div>
                  <h2>{copy.latest}</h2>
                </div>
              </div>
              <div className="verification-request">
                <DataRow label={copy.submitted}>
                  {formatDateTime(latest.submitted_at, locale)}
                </DataRow>
                <DataRow label={copy.reviewed}>
                  {latest.reviewed_at ? formatDateTime(latest.reviewed_at, locale) : t("state.none")}
                </DataRow>
                <DataRow label={copy.document}>
                  {latest.document
                    ? `${latest.document.original_name} (${Math.round(latest.document.size / 1024)} KB)`
                    : t("state.none")}
                </DataRow>
                <DataRow label={copy.note}>{latest.note || t("state.none")}</DataRow>
                <DataRow label={copy.adminNote}>{latest.admin_note || t("state.none")}</DataRow>
              </div>
            </section>
          )}

          {status === "VERIFIED" ? (
            <InlineNote tone="success" title={formatVerification(status, t)}>
              <Link to="/seller" className="text-link">
                {copy.sellerCta} <ArrowUpRight size={14} />
              </Link>
            </InlineNote>
          ) : canSubmit ? (
            <section className="account-card">
              <div className="account-card-head">
                <FileUp size={18} />
                <div>
                  <h2>{copy.newRequest}</h2>
                  <p>{copy.newRequestBody}</p>
                </div>
              </div>
              <div className="stack-form">
                <div className="file-drop">
                  <FileUp size={22} />
                  <strong>{file ? file.name : copy.noFile}</strong>
                  <span>{copy.file}</span>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                    aria-label={copy.file}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => fileRef.current?.click()}
                  >
                    {copy.choose}
                  </button>
                </div>
                <TextAreaField
                  label={copy.noteLabel}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  maxLength={2000}
                  rows={3}
                />
                {error && (
                  <InlineNote tone="danger">
                    {error.message}
                    {error.details ? ` ${JSON.stringify(error.details)}` : ""}
                  </InlineNote>
                )}
                <Button onClick={submit} loading={busy} icon={<FileUp size={16} />}>
                  {busy ? copy.uploading : copy.submit}
                </Button>
              </div>
            </section>
          ) : (
            <InlineNote tone="warn">{copy.pending}</InlineNote>
          )}

          <section className="verification-rules">
            <h2>{copy.rulesTitle}</h2>
            <ol>
              {copy.rules.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ol>
          </section>
        </>
      )}
    </AccountLayout>
  );
}

const NOTIFICATION_ICONS: Record<string, ReactNode> = {
  ORDER: <Package size={17} />,
  PAYMENT: <ReceiptText size={17} />,
  REFUND: <ReceiptText size={17} />,
  DISPUTE: <ShieldQuestion size={17} />,
  SETTLEMENT: <Store size={17} />,
  VERIFICATION: <UserRoundCheck size={17} />,
  SECURITY: <LockKeyhole size={17} />,
};

export function NotificationsPage() {
  const { t, lang, locale } = useI18n();
  const toast = useToast();
  const [tab, setTab] = useState<"all" | "unread">("all");
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [items, setItems] = useState<Notification[]>([]);
  const [error, setError] = useState<ApiError | null>(null);

  useDocumentTitle(t("nav.notifications"));

  const state = useAsync(
    () => notificationsApi.list({ page, page_size: 20, unread: tab === "unread" ? true : undefined }),
    [page, tab],
  );

  useEffect(() => {
    if (state.data) setItems(state.data.results);
  }, [state.data]);

  const copy = {
    fa: {
      eyebrow: "مرکز رویدادها",
      title: "اعلان‌ها",
      lede: "رویدادهای سفارش، پرداخت، تأیید و امنیت؛ فقط آنچه سرور ثبت کرده است.",
      all: "همه",
      unread: "خوانده‌نشده",
      markAll: "همه را خوانده کن",
      markRead: "خوانده شد",
      unreadOne: "خوانده‌نشده",
      empty: "اعلانی وجود ندارد",
      emptyBody: "با تغییر حساب یا انجام سفارش، رویدادها اینجا ظاهر می‌شوند.",
      loading: "در حال دریافت اعلان‌ها…",
      meta: "جزئیات",
    },
    en: {
      eyebrow: "Event centre",
      title: "Notifications",
      lede: "Order, payment, verification and security events — only what the server recorded.",
      all: "All",
      unread: "Unread",
      markAll: "Mark all read",
      markRead: "Read",
      unreadOne: "Unread",
      empty: "No notifications",
      emptyBody: "Events appear here as you use your account or place orders.",
      loading: "Loading notifications…",
      meta: "Details",
    },
  }[lang];

  const markOne = async (id: number) => {
    setBusyId(id);
    setError(null);
    try {
      await notificationsApi.markRead(id);
      setItems((current) =>
        current.map((item) =>
          item.id === id ? { ...item, read_at: new Date().toISOString() } : item,
        ),
      );
    } catch (caught) {
      setError(caught instanceof ApiError ? caught : new ApiError(t("state.errorBody")));
    } finally {
      setBusyId(null);
    }
  };

  const markAll = async () => {
    setMarkingAll(true);
    setError(null);
    try {
      const result = await notificationsApi.markAllRead();
      toast.push(
        lang === "fa" ? `${result.marked_read} اعلان خوانده شد` : `${result.marked_read} notifications marked read`,
        "success",
      );
      state.reload();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught : new ApiError(t("state.errorBody")));
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <AccountLayout active="notifications">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.lede}
        actions={
          <Button
            variant="secondary"
            size="sm"
            loading={markingAll}
            onClick={() => void markAll()}
          >
            {copy.markAll}
          </Button>
        }
      />

      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "all"}
          className={`tab ${tab === "all" ? "active" : ""}`}
          onClick={() => {
            setTab("all");
            setPage(1);
          }}
        >
          {copy.all}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "unread"}
          className={`tab ${tab === "unread" ? "active" : ""}`}
          onClick={() => {
            setTab("unread");
            setPage(1);
          }}
        >
          {copy.unread}
        </button>
      </div>

      {error && <InlineNote tone="danger">{error.message}</InlineNote>}

      {state.loading ? (
        <LoadingState rows={5} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : items.length === 0 ? (
        <EmptyState
          title={copy.empty}
          body={copy.emptyBody}
          icon={<Bell size={22} />}
        />
      ) : (
        <>
          <ul className="notification-list">
            {items.map((item) => {
              const unread = !item.read_at;
              return (
                <li key={item.id} className={`notification-row ${unread ? "unread" : ""}`}>
                  <span className={`notification-icon type-${item.type.toLowerCase()}`}>
                    {NOTIFICATION_ICONS[item.type] ?? <Bell size={17} />}
                  </span>
                  <div className="notification-copy">
                    <div className="notification-head">
                      <strong>{item.title}</strong>
                      <span className="notification-time">{formatRelative(item.created_at, locale)}</span>
                    </div>
                    <p>{item.body}</p>
                    <div className="notification-meta">
                      <Badge tone={unread ? "info" : "muted"}>{unread ? copy.unreadOne : copy.markRead}</Badge>
                      <span>{formatDateTime(item.created_at, locale)}</span>
                      {item.metadata && Object.keys(item.metadata).length > 0 && (
                        <details className="notification-details">
                          <summary>{copy.meta}</summary>
                          <pre>{JSON.stringify(item.metadata, null, 2)}</pre>
                        </details>
                      )}
                    </div>
                  </div>
                  {unread && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm notification-action"
                      disabled={busyId === item.id}
                      onClick={() => void markOne(item.id)}
                    >
                      {busyId === item.id ? <LoaderCircle className="spin" size={15} /> : <CheckCircle2 size={15} />}
                      {copy.markRead}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {state.data && (
            <Pagination
              page={page}
              count={state.data.count}
              pageSize={20}
              onChange={setPage}
            />
          )}
        </>
      )}
    </AccountLayout>
  );
}

export function AccountUnavailablePage({
  title,
  body,
  icon,
}: {
  title: string;
  body: string;
  icon?: ReactNode;
}) {
  const { t } = useI18n();
  useDocumentTitle(title);
  return (
    <AccountLayout active="overview">
      <PageHeader eyebrow={t("common.apiUnavailable")} title={title} description={body} />
      <EmptyState
        title={title}
        body={body}
        icon={icon ?? <Sparkles size={22} />}
        action={
          <Link to="/account" className="btn btn-secondary btn-sm">
            {t("nav.account")} <ArrowUpRight size={14} />
          </Link>
        }
      />
    </AccountLayout>
  );
}

export function UnavailableFeaturePage({ kind }: { kind: "wishlist" | "chat" | "reviews" | "sessions" }) {
  const { t } = useI18n();
  const map = {
    wishlist: { key: "wishlist", icon: <Sparkles size={22} /> },
    chat: { key: "chat", icon: <MessageSquareOff size={22} /> },
    reviews: { key: "reviews", icon: <Sparkles size={22} /> },
    sessions: { key: "sessions", icon: <LockKeyhole size={22} /> },
  } as const;
  const entry = map[kind];
  return (
    <AccountUnavailablePage
      title={t(`${entry.key}.unavailableTitle` as "chat.unavailableTitle")}
      body={t(`${entry.key}.unavailableBody` as "chat.unavailableBody")}
      icon={entry.icon}
    />
  );
}

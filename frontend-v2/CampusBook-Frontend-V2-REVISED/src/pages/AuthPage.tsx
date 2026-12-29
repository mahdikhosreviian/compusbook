import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  LockKeyhole,
  LogIn,
  Phone,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from "lucide-react";
import { ApiError } from "../api/client";
import { authApi, universitiesApi } from "../api/endpoints";
import type { OtpChallenge } from "../api/types";
import { useAuth } from "../lib/auth";
import { useI18n } from "../lib/i18n";
import { useToast } from "../lib/toast";
import { useAsync, useDocumentTitle } from "../lib/useAsync";
import {
  Badge,
  Button,
  Field,
  InlineNote,
  SelectField,
  TextField,
  fieldError,
} from "../components/ui";

type Mode = "login" | "otp" | "register-phone" | "register-code" | "register-profile";

const PASSWORD_MIN = 8;

export function AuthPage() {
  const { t, lang, locale } = useI18n();
  const { user, signInWithPassword, signInWithOtp, registerComplete, signOut } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

  const [mode, setMode] = useState<Mode>("login");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [fullName, setFullName] = useState("");
  const [university, setUniversity] = useState("");
  const [studentNumber, setStudentNumber] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  const [pendingPhone, setPendingPhone] = useState("");
  const [countdown, setCountdown] = useState(0);

  useDocumentTitle(t("auth.login"));

  const universitiesState = useAsync(() => universitiesApi.list({ page_size: 100 }), []);
  const universities = universitiesState.data?.results ?? [];

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setInterval(() => setCountdown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

  if (user) {
    return (
      <div className="route-view container auth-page">
        <div className="auth-signed-in">
          <span className="auth-signed-icon"><CheckCircle2 size={26} /></span>
          <Badge tone="success" dot>
            {user.profile_status === "VERIFIED" ? t("verification.VERIFIED") : t("verification.UNVERIFIED")}
          </Badge>
          <h1>{lang === "fa" ? "شما وارد شده‌اید" : "You are signed in"}</h1>
          <p>
            {lang === "fa"
              ? `${user.full_name}، با شمارهٔ ${user.phone} وارد شده‌اید.`
              : `${user.full_name}, you are signed in with ${user.phone}.`}
          </p>
          <div className="auth-signed-actions">
            <Link to="/account" className="btn btn-primary">
              {t("nav.account")}
            </Link>
            <Link to="/account/orders" className="btn btn-secondary">
              {t("nav.orders")}
            </Link>
            <Button
              variant="ghost"
              onClick={async () => {
                await signOut();
                toast.push(t("nav.logout"), "info");
              }}
            >
              {t("nav.logout")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const copy = {
    fa: {
      visualEyebrow: "ورود به مدار",
      visualTitle: "دانش، از دستی به دست دیگر.",
      visualBody: "با شمارهٔ موبایل واقعی وارد شوید. برای انتشار آگهی، تأیید دانشجویی لازم است؛ خرید و مرور آزاد است.",
      loginTitle: "ورود به حساب",
      loginLede: "با شمارهٔ موبایل و رمز عبور، یا با کد یک‌بارمصرف وارد شوید.",
      registerTitle: "ساخت حساب تازه",
      registerLede: "اول شمارهٔ موبایل را وارد کنید تا کد تأیید بیاید؛ بعد از آن مشخصات حساب را تکمیل می‌کنید.",
      otpTitle: "ورود با کد یک‌بارمصرف",
      otpLede: "کد ۶ رقمی به شمارهٔ ثبت‌شده ارسال می‌شود. در محیط توسعه، کد آزمایشی در همین صفحه نمایش داده می‌شود.",
      codeStepTitle: "کد تأیید را وارد کنید",
      codeStepLede: "کد ۶ رقمی به شمارهٔ شما ارسال شد. پس از تأیید، مشخصات حساب را تکمیل می‌کنید.",
      profileStepTitle: "تکمیل مشخصات",
      profileStepLede: "نام، رمز عبور و دانشگاه خود را ثبت کنید. تأیید دانشجویی مرحلهٔ جداگانه است.",
      phone: "شماره موبایل",
      phoneHint: "مثال: ۰۹۱۲۱۲۳۴۵۶۷",
      password: "رمز عبور",
      passwordConfirm: "تکرار رمز",
      fullName: "نام و نام خانوادگی",
      university: "دانشگاه",
      universityPlaceholder: "انتخاب دانشگاه (اختیاری)",
      studentNumber: "شماره دانشجویی (اختیاری)",
      login: "ورود",
      register: "ساخت حساب",
      sendOtp: "ارسال کد",
      verify: "تأیید و ورود",
      continue: "ادامه",
      complete: "ساخت حساب و ورود",
      resend: "ارسال دوبارهٔ کد",
      changePhone: "تغییر شماره",
      back: "بازگشت",
      otpCode: "کد ۶ رقمی",
      noPassword: "رمز را فراموش کرده‌اید؟ ورود با کد",
      withPassword: "بازگشت به ورود با رمز",
      noAccount: "حساب ندارید؟",
      haveAccount: "حساب دارید؟",
      createOne: "ساخت حساب",
      signIn: "ورود",
      loginInstead: "ورود با این شماره",
      phoneTaken: "این شماره قبلاً ثبت شده است. از ورود با کد یا رمز استفاده کنید.",
      debug: "کد توسعه",
      debugNote: "این کد فقط در محیط آزمایشی برمی‌گردد؛ در تولید ارسال پیامک انجام می‌شود.",
      expires: "اعتبار",
      seconds: "ثانیه",
      registeredPhone: "شمارهٔ در انتظار تأیید",
      forgotPass: "بازیابی رمز عبور در API تعریف نشده است؛ از ورود با کد یا پشتیبانی مسیرهای واقعی استفاده کنید.",
      secure: "ورود با JWT؛ رمز عبور در مرورگر ذخیره نمی‌شود.",
      passwordRule: "حداقل ۸ نویسه؛ رمزهای رایج و کوتاه در سرور رد می‌شوند.",
      phoneRequired: "شمارهٔ موبایل را وارد کنید.",
      passwordRequired: "رمز عبور را وارد کنید.",
      mismatch: "رمز و تکرار آن یکسان نیستند.",
      short: "رمز عبور باید حداقل ۸ نویسه باشد.",
      nameRequired: "نام و نام خانوادگی را وارد کنید.",
      codeRequired: "کد باید ۶ رقم باشد.",
      genericError: "درخواست انجام نشد.",
      otherMethods: "روش دیگر",
    },
    en: {
      visualEyebrow: "Enter the orbit",
      visualTitle: "Knowledge, passed hand to hand.",
      visualBody: "Sign in with a real mobile number. Publishing requires student verification; browsing and buying are open.",
      loginTitle: "Sign in",
      loginLede: "Use your mobile number and password, or a one-time code.",
      registerTitle: "Create a new account",
      registerLede: "Start with your mobile number to receive a code, then complete your account details.",
      otpTitle: "Sign in with a one-time code",
      otpLede: "A 6-digit code is sent to the registered number. In development, the test code is shown here.",
      codeStepTitle: "Enter the verification code",
      codeStepLede: "A 6-digit code was sent to your number. After verifying it, complete your account details.",
      profileStepTitle: "Complete your details",
      profileStepLede: "Set your name, password and university. Student verification remains a separate step.",
      phone: "Mobile number",
      phoneHint: "Example: 09121234567",
      password: "Password",
      passwordConfirm: "Confirm password",
      fullName: "Full name",
      university: "University",
      universityPlaceholder: "Select university (optional)",
      studentNumber: "Student number (optional)",
      login: "Sign in",
      register: "Create account",
      sendOtp: "Send code",
      verify: "Verify and sign in",
      continue: "Continue",
      complete: "Create account and sign in",
      resend: "Resend code",
      changePhone: "Change number",
      back: "Back",
      otpCode: "6-digit code",
      noPassword: "Forgot your password? Use a code",
      withPassword: "Back to password sign-in",
      noAccount: "No account?",
      haveAccount: "Have an account?",
      createOne: "Create account",
      signIn: "Sign in",
      loginInstead: "Sign in with this number",
      phoneTaken: "This number is already registered. Use code or password sign-in.",
      debug: "Development code",
      debugNote: "This code is only returned in test environments; production sends an SMS.",
      expires: "Expires in",
      seconds: "seconds",
      registeredPhone: "Number awaiting verification",
      forgotPass: "Password recovery is not defined in the API; use code sign-in or the real follow-up paths.",
      secure: "JWT sign-in; your password is never stored in the browser.",
      passwordRule: "At least 8 characters; the server rejects short or common passwords.",
      phoneRequired: "Enter your mobile number.",
      passwordRequired: "Enter your password.",
      mismatch: "Passwords do not match.",
      short: "Password must be at least 8 characters.",
      nameRequired: "Enter your full name.",
      codeRequired: "The code must be 6 digits.",
      genericError: "The request did not complete.",
      otherMethods: "Other methods",
    },
  }[lang];

  const handleError = (caught: unknown) => {
    if (caught instanceof ApiError) {
      setError(caught);
      if (caught.code === "phone_not_verified") {
        setModalHint();
      }
    } else {
      setError(new ApiError(copy.genericError));
    }
  };

  const setModalHint = () => {
    setMessage(
      lang === "fa"
        ? "شماره تأیید نشده است. با کد یک‌بارمصرف وارد شوید."
        : "This number is not verified. Sign in with a one-time code.",
    );
  };

  const submitLogin = async () => {
    setError(null);
    setMessage(null);
    if (!phone.trim()) {
      setError(new ApiError(copy.phoneRequired, { details: { phone: copy.phoneRequired } }));
      return;
    }
    if (!password) {
      setError(new ApiError(copy.passwordRequired, { details: { password: copy.passwordRequired } }));
      return;
    }
    setBusy(true);
    try {
      const next = await signInWithPassword(phone.trim(), password);
      toast.push(lang === "fa" ? "خوش آمدید" : "Welcome", "success");
      navigate(from ?? (next.is_staff ? "/admin" : "/account"), { replace: true });
    } catch (caught) {
      handleError(caught);
    } finally {
      setBusy(false);
    }
  };

  const requestOtp = async (targetPhone: string) => {
    setError(null);
    setMessage(null);
    if (!targetPhone.trim()) {
      setError(new ApiError(copy.phoneRequired, { details: { phone: copy.phoneRequired } }));
      return;
    }
    setBusy(true);
    try {
      const result = await authApi.requestOtp(targetPhone.trim());
      setChallenge(result);
      setPendingPhone(targetPhone.trim());
      setCountdown(result.expires_in ?? 120);
      setCode("");
      setMode("otp");
      setMessage(result.detail ?? null);
    } catch (caught) {
      handleError(caught);
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async () => {
    setError(null);
    if (!/^\d{6}$/.test(code)) {
      setError(
        new ApiError(lang === "fa" ? "کد باید ۶ رقم باشد." : "The code must be 6 digits.", {
          details: { code: lang === "fa" ? "کد باید ۶ رقم باشد." : "The code must be 6 digits." },
        }),
      );
      return;
    }
    setBusy(true);
    try {
      const next = await signInWithOtp(pendingPhone || phone.trim(), code);
      toast.push(lang === "fa" ? "با موفقیت وارد شدید" : "Signed in", "success");
      navigate(from ?? (next.is_staff ? "/admin" : "/account"), { replace: true });
    } catch (caught) {
      handleError(caught);
    } finally {
      setBusy(false);
    }
  };

  const startRegistration = async (targetPhone = phone) => {
    setError(null);
    setMessage(null);
    if (!targetPhone.trim()) {
      setError(new ApiError(copy.phoneRequired, { details: { phone: copy.phoneRequired } }));
      return;
    }
    setBusy(true);
    try {
      const result = await authApi.requestRegisterOtp(targetPhone.trim());
      setChallenge(result);
      setPendingPhone(targetPhone.trim());
      setCountdown(result.expires_in ?? 120);
      setCode("");
      setMode("register-code");
      setMessage(result.detail ?? null);
    } catch (caught) {
      handleError(caught);
    } finally {
      setBusy(false);
    }
  };

  const continueRegistration = () => {
    setError(null);
    if (!/^\d{6}$/.test(code)) {
      setError(new ApiError(copy.codeRequired, { details: { code: copy.codeRequired } }));
      return;
    }
    setMessage(null);
    setMode("register-profile");
  };

  const completeRegistration = async () => {
    setError(null);
    setMessage(null);
    if (!/^\d{6}$/.test(code)) {
      setMode("register-code");
      setError(new ApiError(copy.codeRequired, { details: { code: copy.codeRequired } }));
      return;
    }
    const details: Record<string, string> = {};
    if (!fullName.trim()) details.full_name = copy.nameRequired;
    if (password.length < PASSWORD_MIN) details.password = copy.short;
    if (password !== passwordConfirm) details.password_confirm = copy.mismatch;
    if (Object.keys(details).length > 0) {
      setError(new ApiError(copy.genericError, { details }));
      return;
    }
    setBusy(true);
    try {
      const next = await registerComplete({
        phone: pendingPhone || phone.trim(),
        code,
        password,
        password_confirm: passwordConfirm,
        full_name: fullName.trim(),
        university: university ? Number(university) : null,
        student_number: studentNumber.trim(),
      });
      toast.push(
        lang === "fa" ? "حساب ساخته شد و وارد شدید" : "Account created and signed in",
        "success",
      );
      navigate(next.is_staff ? "/admin" : "/account", { replace: true });
    } catch (caught) {
      handleError(caught);
      if (caught instanceof ApiError && caught.code === "otp_invalid") {
        setMode("register-code");
      }
      if (caught instanceof ApiError && caught.code === "phone_exists") {
        setMode("register-phone");
      }
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setMessage(null);
    setChallenge(null);
  };

  const goBack = () => {
    setError(null);
    setMessage(null);
    if (mode === "register-profile") setMode("register-code");
    else if (mode === "register-code") setMode("register-phone");
    else if (mode === "otp") setMode("login");
    else switchMode("login");
  };

  return (
    <div className="route-view auth-page">
      <div className="auth-shell">
        <section className="auth-visual">
          <div className="auth-visual-bg" aria-hidden="true" />
          <div className="auth-orbit-objects" aria-hidden="true">
            <img src="/assets/orbit-book.png" alt="" className="auth-object obj-book" />
            <img src="/assets/orbit-blackhole.png" alt="" className="auth-object obj-blackhole" />
            <img src="/assets/orbit-statue.png" alt="" className="auth-object obj-statue" />
          </div>
          <div className="auth-visual-copy">
            <span className="eyebrow">
              <Sparkles size={14} /> {copy.visualEyebrow}
            </span>
            <h1>{copy.visualTitle}</h1>
            <p>{copy.visualBody}</p>
            <div className="auth-proof">
              <span><ShieldCheck size={16} /> {copy.secure}</span>
              <span><LockKeyhole size={16} /> JWT · CampusBook</span>
            </div>
          </div>
          <div className="auth-visual-foot">
            <span className="live-dot" /> API {lang === "fa" ? "واقعی" : "live"} · {locale}
          </div>
        </section>

        <section className="auth-panel">
          {mode === "login" || mode === "register-phone" ? (
            <div className="auth-mode-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "login"}
                className={mode === "login" ? "active" : ""}
                onClick={() => switchMode("login")}
              >
                <LogIn size={16} /> {copy.login}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "register-phone"}
                className={mode === "register-phone" ? "active" : ""}
                onClick={() => switchMode("register-phone")}
              >
                <UserPlus size={16} /> {copy.register}
              </button>
            </div>
          ) : (
            <button type="button" className="auth-back" onClick={goBack}>
              <ArrowLeft size={15} /> {copy.back}
            </button>
          )}

          <div className="auth-panel-head">
            <h2>
              {mode === "login"
                ? copy.loginTitle
                : mode === "register-phone"
                  ? copy.registerTitle
                  : mode === "register-code"
                    ? copy.codeStepTitle
                    : mode === "register-profile"
                      ? copy.profileStepTitle
                      : copy.otpTitle}
            </h2>
            <p>
              {mode === "login"
                ? copy.loginLede
                : mode === "register-phone"
                  ? copy.registerLede
                  : mode === "register-code"
                    ? copy.codeStepLede
                    : mode === "register-profile"
                      ? copy.profileStepLede
                      : copy.otpLede}
            </p>
          </div>

          {mode === "login" && (
            <form
              className="auth-form"
              onSubmit={(event) => {
                event.preventDefault();
                void submitLogin();
              }}
            >
              <TextField
                label={copy.phone}
                hint={copy.phoneHint}
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                error={fieldError(error, "phone")}
                inputMode="tel"
                autoComplete="tel"
                dir="ltr"
                placeholder="09xxxxxxxxx"
                required
              />
              <TextField
                label={copy.password}
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                error={fieldError(error, "password")}
                autoComplete="current-password"
                required
              />
              {error && !error.details && <InlineNote tone="danger">{error.message}</InlineNote>}
              {Boolean(error?.details) && !fieldError(error, "phone") && !fieldError(error, "password") && (
                <InlineNote tone="danger">{error?.message}</InlineNote>
              )}
              {message && <InlineNote tone="info">{message}</InlineNote>}
              <Button type="submit" size="lg" loading={busy} className="btn-block">
                {copy.login}
              </Button>
              <button
                type="button"
                className="auth-alt-link"
                onClick={() => {
                  setPendingPhone(phone);
                  switchMode("otp");
                  if (phone.trim()) void requestOtp(phone);
                }}
              >
                <KeyRound size={15} /> {copy.noPassword}
              </button>
              <p className="auth-note">{copy.forgotPass}</p>
            </form>
          )}

          {mode === "otp" && (
            <form
              className="auth-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (!challenge) void requestOtp(phone);
                else void verifyOtp();
              }}
            >
              <TextField
                label={copy.phone}
                hint={copy.phoneHint}
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                error={fieldError(error, "phone")}
                inputMode="tel"
                autoComplete="tel"
                dir="ltr"
                placeholder="09xxxxxxxxx"
                required
              />
              {!challenge ? (
                <Button type="submit" size="lg" loading={busy} className="btn-block">
                  {copy.sendOtp}
                </Button>
              ) : (
                <>
                  <Field
                    label={copy.otpCode}
                    error={fieldError(error, "code")}
                    hint={
                      countdown > 0
                        ? `${copy.expires} ${new Intl.NumberFormat(locale).format(countdown)} ${copy.seconds}`
                        : undefined
                    }
                  >
                    <input
                      className="input otp-input"
                      value={code}
                      onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      dir="ltr"
                      placeholder="••••••"
                      maxLength={6}
                    />
                  </Field>
                  {challenge.debug_code && (
                    <InlineNote tone="warn" title={copy.debug}>
                      <code className="debug-code">{challenge.debug_code}</code>
                      <span className="small"> {copy.debugNote}</span>
                    </InlineNote>
                  )}
                  {error && <InlineNote tone="danger">{error.message}</InlineNote>}
                  <Button type="submit" size="lg" loading={busy} className="btn-block">
                    {copy.verify}
                  </Button>
                  <div className="auth-inline-actions">
                    <button
                      type="button"
                      className="auth-alt-link"
                      disabled={busy || countdown > 0}
                      onClick={() => void requestOtp(phone)}
                    >
                      {copy.resend}
                    </button>
                    <button
                      type="button"
                      className="auth-alt-link"
                      onClick={() => {
                        setChallenge(null);
                        setCode("");
                        setMode("login");
                      }}
                    >
                      {copy.withPassword}
                    </button>
                  </div>
                </>
              )}
              {!challenge && error && <InlineNote tone="danger">{error.message}</InlineNote>}
              {!challenge && message && <InlineNote tone="info">{message}</InlineNote>}
            </form>
          )}

          {mode === "register-phone" && (
            <form
              className="auth-form"
              onSubmit={(event) => {
                event.preventDefault();
                void startRegistration();
              }}
            >
              <TextField
                label={copy.phone}
                hint={copy.phoneHint}
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                error={fieldError(error, "phone")}
                inputMode="tel"
                autoComplete="tel"
                dir="ltr"
                placeholder="09xxxxxxxxx"
                required
              />
              {error && <InlineNote tone="danger">{error.message}</InlineNote>}
              {message && <InlineNote tone="info">{message}</InlineNote>}
              <Button type="submit" size="lg" loading={busy} className="btn-block">
                {copy.sendOtp}
              </Button>
              <p className="auth-switch">
                {copy.haveAccount}{" "}
                <button type="button" className="text-link" onClick={() => switchMode("login")}>
                  {copy.signIn} <ArrowRight size={13} />
                </button>
              </p>
            </form>
          )}

          {mode === "register-code" && (
            <form
              className="auth-form"
              onSubmit={(event) => {
                event.preventDefault();
                continueRegistration();
              }}
            >
              <div className="registered-phone">
                <span><Phone size={15} /> {copy.registeredPhone}</span>
                <strong dir="ltr">{pendingPhone}</strong>
              </div>
              <Field
                label={copy.otpCode}
                error={fieldError(error, "code")}
                hint={
                  countdown > 0
                    ? `${copy.expires} ${new Intl.NumberFormat(locale).format(countdown)} ${copy.seconds}`
                    : undefined
                }
              >
                <input
                  className="input otp-input"
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  dir="ltr"
                  placeholder="••••••"
                  maxLength={6}
                />
              </Field>
              {challenge?.debug_code && (
                <InlineNote tone="warn" title={copy.debug}>
                  <code className="debug-code">{challenge.debug_code}</code>
                  <span className="small"> {copy.debugNote}</span>
                </InlineNote>
              )}
              {error && <InlineNote tone="danger">{error.message}</InlineNote>}
              {message && <InlineNote tone="info">{message}</InlineNote>}
              <Button type="submit" size="lg" loading={busy} className="btn-block">
                {copy.continue}
              </Button>
              <div className="auth-inline-actions">
                <button
                  type="button"
                  className="auth-alt-link"
                  disabled={busy || countdown > 0}
                  onClick={() => void startRegistration(pendingPhone || phone)}
                >
                  {copy.resend}
                </button>
                <button type="button" className="auth-alt-link" onClick={() => setMode("register-phone")}>
                  {copy.changePhone}
                </button>
              </div>
            </form>
          )}

          {mode === "register-profile" && (
            <form
              className="auth-form"
              onSubmit={(event) => {
                event.preventDefault();
                void completeRegistration();
              }}
            >
              <div className="registered-phone">
                <span><Phone size={15} /> {copy.registeredPhone}</span>
                <strong dir="ltr">{pendingPhone}</strong>
              </div>
              <TextField
                label={copy.fullName}
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                error={fieldError(error, "full_name")}
                autoComplete="name"
                required
              />
              <div className="auth-form-row">
                <TextField
                  label={copy.password}
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  error={fieldError(error, "password")}
                  autoComplete="new-password"
                  required
                />
                <TextField
                  label={copy.passwordConfirm}
                  type="password"
                  value={passwordConfirm}
                  onChange={(event) => setPasswordConfirm(event.target.value)}
                  error={fieldError(error, "password_confirm")}
                  autoComplete="new-password"
                  required
                />
              </div>
              <p className="auth-note tight">{copy.passwordRule}</p>
              <SelectField
                label={copy.university}
                value={university}
                onChange={(event) => setUniversity(event.target.value)}
                error={fieldError(error, "university")}
                disabled={universitiesState.loading}
              >
                <option value="">{copy.universityPlaceholder}</option>
                {universities.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name} — {entry.city}
                  </option>
                ))}
              </SelectField>
              <TextField
                label={copy.studentNumber}
                value={studentNumber}
                onChange={(event) => setStudentNumber(event.target.value)}
                error={fieldError(error, "student_number")}
                dir="ltr"
              />
              {error && !error.details && <InlineNote tone="danger">{error.message}</InlineNote>}
              {Boolean(error?.details) && (
                <InlineNote tone="danger">{error?.message}</InlineNote>
              )}
              <Button type="submit" size="lg" loading={busy} className="btn-block">
                {copy.complete}
              </Button>
              <p className="auth-switch">
                {copy.haveAccount}{" "}
                <button type="button" className="text-link" onClick={() => switchMode("login")}>
                  {copy.signIn} <ArrowRight size={13} />
                </button>
              </p>
            </form>
          )}

          <div className="auth-panel-foot">
            <LockKeyhole size={13} /> {copy.secure}
          </div>
        </section>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { universitiesApi } from "../api/endpoints";
import type { University } from "../api/types";
import { useApiResource } from "../hooks/useApiResource";
import { usePageMeta } from "../hooks/useUtilities";
import { useI18n } from "../i18n/I18nContext";
import { useAuth } from "../context/AuthContext";
import { maskPhone } from "../lib/format";
import { errorFields, errorText, fieldError } from "../lib/errors";
import { TextField, SelectField, CheckboxField } from "../components/ui/Field";
import { Button } from "../components/ui/Button";
import { InlineNotice } from "../components/ui/States";
import { IconBook, IconCheck, IconShield, IconSparkles } from "../components/Icons";

type Mode = "login" | "register";
type Step = "login" | "login-otp" | "register" | "register-otp";
type LoginMethod = "password" | "otp";

function safeNext(value: string | null): string {
  if (!value) return "/";
  const decoded = decodeURIComponent(value);
  if (!decoded.startsWith("/") || decoded.startsWith("//")) return "/";
  return decoded;
}

export default function AuthPage() {
  const { t } = useI18n();
  const { isAuthenticated, loginWithPassword, requestOtp, verifyOtp, register } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = useMemo(() => safeNext(params.get("next")), [params]);
  const initialMode: Mode = params.get("mode") === "register" ? "register" : "login";

  usePageMeta(t("auth.title"), t("auth.loginSubtitle"));

  const [mode, setMode] = useState<Mode>(initialMode);
  const [step, setStep] = useState<Step>(initialMode);
  const [method, setMethod] = useState<LoginMethod>("password");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [fullName, setFullName] = useState("");
  const [university, setUniversity] = useState("");
  const [studentNumber, setStudentNumber] = useState("");
  const [code, setCode] = useState("");
  const [terms, setTerms] = useState(false);
  const [debugCode, setDebugCode] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [busy, setBusy] = useState<"login" | "otp-request" | "otp-verify" | "register" | null>(null);

  const universities = useApiResource<University[]>(
    async () => {
      const data = await universitiesApi.list();
      return data.results;
    },
    [],
    mode === "register",
  );

  useEffect(() => {
    setMode(initialMode);
    setStep(initialMode);
    setErrors({});
    setGeneral(null);
  }, [initialMode]);

  const switchMode = (nextMode: Mode) => {
    setMode(nextMode);
    setStep(nextMode);
    setErrors({});
    setGeneral(null);
    setCode("");
    setDebugCode(null);
  };

  const submitLogin = async () => {
    if (!phone.trim() || !password) {
      setErrors({
        phone: !phone.trim() ? t("error.validation") : "",
        password: !password ? t("error.validation") : "",
      });
      return;
    }
    setBusy("login");
    setErrors({});
    setGeneral(null);
    try {
      await loginWithPassword(phone.trim(), password);
      navigate(next, { replace: true });
    } catch (error) {
      setErrors(errorFields(error));
      setGeneral(errorText(error, t));
    } finally {
      setBusy(null);
    }
  };

  const sendOtp = async (purpose: "login" | "register") => {
    if (!phone.trim()) {
      setErrors({ phone: t("error.validation") });
      return;
    }
    setBusy("otp-request");
    setErrors({});
    setGeneral(null);
    try {
      const challenge = await requestOtp(phone.trim());
      setDebugCode(challenge.debug_code ?? null);
      setStep(purpose === "register" ? "register-otp" : "login-otp");
    } catch (error) {
      setErrors(errorFields(error));
      setGeneral(errorText(error, t));
    } finally {
      setBusy(null);
    }
  };

  const submitOtp = async () => {
    if (!/^\d{6}$/.test(code.trim())) {
      setErrors({ code: t("error.otpFormat") });
      return;
    }
    setBusy("otp-verify");
    setErrors({});
    setGeneral(null);
    try {
      await verifyOtp(phone.trim(), code.trim());
      navigate(next, { replace: true });
    } catch (error) {
      setErrors(errorFields(error));
      setGeneral(errorText(error, t));
    } finally {
      setBusy(null);
    }
  };

  const submitRegister = async () => {
    const nextErrors: Record<string, string> = {};
    if (!phone.trim()) nextErrors.phone = t("error.validation");
    if (!fullName.trim()) nextErrors.full_name = t("error.validation");
    if (!password) nextErrors.password = t("error.validation");
    if (password !== passwordConfirm) {
      nextErrors.password_confirm = t("error.passwordMismatch");
    }
    if (!terms) nextErrors.terms = t("error.termsRequired");
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setBusy("register");
    setErrors({});
    setGeneral(null);
    try {
      await register({
        phone: phone.trim(),
        password,
        password_confirm: passwordConfirm,
        full_name: fullName.trim(),
        university: university ? Number(university) : null,
        student_number: studentNumber.trim(),
      });
      setCode("");
      await sendOtp("register");
    } catch (error) {
      setErrors(errorFields(error));
      setGeneral(errorText(error, t));
    } finally {
      setBusy(null);
    }
  };

  const otpSent = step === "login-otp" || step === "register-otp";

  return (
    <div className="container container--auth auth-page">
      <div className="auth-shell">
        <aside className="auth-aside">
          <Link to="/" className="brand" aria-label="CampusBook">
            <span className="brand__mark" aria-hidden="true">
              <IconBook size={22} />
            </span>
            <span className="brand__text">
              <span className="brand__wordmark">CampusBook</span>
              <span className="brand__sub">University Book Market</span>
            </span>
          </Link>
          <h2 className="auth-aside__title">
            {mode === "login" ? t("auth.loginTitle") : t("auth.registerTitle")}
          </h2>
          <p className="auth-aside__text">
            {mode === "login" ? t("auth.loginSubtitle") : t("auth.registerSubtitle")}
          </p>
          <ul className="auth-aside__points">
            <li>{t("verification.whyText")}</li>
            <li>{t("seller.newSubtitle")}</li>
            <li>{t("auth.backendNote")}</li>
          </ul>
        </aside>

        <main className="auth-main">
          {isAuthenticated ? (
            <InlineNotice
              tone="success"
              title={t("common.account")}
              action={
                <Link className="btn btn--secondary btn--sm" to={next}>
                  {t("common.continue")}
                </Link>
              }
            >
              {t("auth.loginSubtitle")}
            </InlineNotice>
          ) : null}

          {mode === "login" && step === "login" ? (
            <>
              <div className="auth-tabs">
                <button type="button" className="is-active">
                  {t("common.login")}
                </button>
                <button type="button" onClick={() => switchMode("register")}>
                  {t("common.register")}
                </button>
              </div>

              <div className="auth-method">
                <button
                  type="button"
                  onClick={() => {
                    setMethod(method === "password" ? "otp" : "password");
                    setErrors({});
                    setGeneral(null);
                  }}
                >
                  {method === "password" ? t("auth.otpLogin") : t("auth.passwordLogin")}
                </button>
              </div>

              <form
                className="auth-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (method === "password") void submitLogin();
                  else void sendOtp("login");
                }}
              >
                <TextField
                  label={t("auth.phone")}
                  type="tel"
                  inputMode="tel"
                  inputDir="ltr"
                  autoComplete="tel"
                  placeholder={t("auth.phonePlaceholder")}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  error={fieldError(errors, "phone", t)}
                  required
                />
                {method === "password" ? (
                  <TextField
                    label={t("auth.password")}
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    error={fieldError(errors, "password", t)}
                    required
                  />
                ) : null}

                {general ? <InlineNotice tone="danger">{general}</InlineNotice> : null}

                <Button
                  type="submit"
                  size="lg"
                  fullWidth
                  loading={busy === "login" || busy === "otp-request"}
                  className="auth-form__submit"
                >
                  {method === "password"
                    ? busy === "login"
                      ? t("auth.loggingIn")
                      : t("auth.loginButton")
                    : busy === "otp-request"
                      ? t("auth.requestingOtp")
                      : t("auth.requestOtp")}
                </Button>

                <p className="auth-switch">
                  {t("auth.noAccount")}{" "}
                  <button type="button" onClick={() => switchMode("register")}>
                    {t("auth.goRegister")}
                  </button>
                </p>
              </form>
            </>
          ) : null}

          {mode === "login" && step === "login-otp" ? (
            <OtpPanel
              title={t("auth.otpLogin")}
              phone={phone}
              code={code}
              setCode={setCode}
              error={fieldError(errors, "code", t)}
              general={general}
              debugCode={debugCode}
              busy={busy === "otp-verify" || busy === "otp-request"}
              verifying={busy === "otp-verify"}
              onVerify={() => void submitOtp()}
              onResend={() => void sendOtp("login")}
              onBack={() => {
                setStep("login");
                setCode("");
                setErrors({});
                setGeneral(null);
              }}
            />
          ) : null}

          {mode === "register" && step === "register" ? (
            <>
              <div className="auth-tabs">
                <button type="button" onClick={() => switchMode("login")}>
                  {t("common.login")}
                </button>
                <button type="button" className="is-active">
                  {t("common.register")}
                </button>
              </div>

              <form
                className="auth-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitRegister();
                }}
              >
                <div className="auth-form__row">
                  <TextField
                    label={t("auth.phone")}
                    type="tel"
                    inputMode="tel"
                    inputDir="ltr"
                    autoComplete="tel"
                    placeholder={t("auth.phonePlaceholder")}
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    error={fieldError(errors, "phone", t)}
                    required
                  />
                  <TextField
                    label={t("auth.fullName")}
                    autoComplete="name"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    error={fieldError(errors, "full_name", t)}
                    required
                  />
                </div>
                <div className="auth-form__row">
                  <TextField
                    label={t("auth.password")}
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    hint={t("auth.passwordHint")}
                    error={fieldError(errors, "password", t)}
                    required
                  />
                  <TextField
                    label={t("auth.passwordConfirm")}
                    type="password"
                    autoComplete="new-password"
                    value={passwordConfirm}
                    onChange={(event) => setPasswordConfirm(event.target.value)}
                    error={fieldError(errors, "password_confirm", t)}
                    required
                  />
                </div>
                <div className="auth-form__row">
                  <SelectField
                    label={t("auth.university")}
                    value={university}
                    onChange={(event) => setUniversity(event.target.value)}
                    error={fieldError(errors, "university", t)}
                    hint={universities.error ? t("common.unavailableShort") : undefined}
                  >
                    <option value="">{t("auth.selectUniversity")}</option>
                    {(universities.data ?? []).map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name}
                      </option>
                    ))}
                  </SelectField>
                  <TextField
                    label={`${t("auth.studentNumber")} (${t("common.optional")})`}
                    inputDir="ltr"
                    value={studentNumber}
                    onChange={(event) => setStudentNumber(event.target.value)}
                    error={fieldError(errors, "student_number", t)}
                  />
                </div>

                <CheckboxField
                  checked={terms}
                  onChange={(event) => setTerms(event.target.checked)}
                  label={t("auth.terms")}
                />
                {errors.terms ? (
                  <span className="field__message field__message--error">{errors.terms}</span>
                ) : null}

                {general ? <InlineNotice tone="danger">{general}</InlineNotice> : null}

                <Button
                  type="submit"
                  size="lg"
                  fullWidth
                  loading={busy === "register" || busy === "otp-request"}
                  className="auth-form__submit"
                >
                  {busy === "register"
                    ? t("auth.registering")
                    : busy === "otp-request"
                      ? t("auth.requestingOtp")
                      : t("auth.registerButton")}
                </Button>

                <p className="auth-switch">
                  {t("auth.haveAccount")}{" "}
                  <button type="button" onClick={() => switchMode("login")}>
                    {t("auth.goLogin")}
                  </button>
                </p>
              </form>
            </>
          ) : null}

          {mode === "register" && step === "register-otp" ? (
            <>
              <InlineNotice tone="success" title={t("auth.registerSuccess")} className="mb-2">
                {t("auth.otpSent")}
              </InlineNotice>
              <OtpPanel
                title={t("auth.verifyOtp")}
                phone={phone}
                code={code}
                setCode={setCode}
                error={fieldError(errors, "code", t)}
                general={general}
                debugCode={debugCode}
                busy={busy === "otp-verify" || busy === "otp-request"}
                verifying={busy === "otp-verify"}
                onVerify={() => void submitOtp()}
                onResend={() => void sendOtp("register")}
                onBack={() => {
                  setStep("register");
                  setCode("");
                  setErrors({});
                  setGeneral(null);
                }}
              />
            </>
          ) : null}

          {otpSent ? (
            <p className="small muted mt-2">
              <IconShield size={13} /> {t("auth.otpPurpose")} · {maskPhone(phone)}
            </p>
          ) : null}

          <p className="small muted mt-3">
            {t("auth.needHelp")} <Link to="/support">{t("common.support")}</Link>
          </p>
        </main>
      </div>
    </div>
  );
}

function OtpPanel({
  title,
  phone,
  code,
  setCode,
  error,
  general,
  debugCode,
  busy,
  verifying,
  onVerify,
  onResend,
  onBack,
}: {
  title: string;
  phone: string;
  code: string;
  setCode: (value: string) => void;
  error?: string;
  general: string | null;
  debugCode: string | null;
  busy: boolean;
  verifying: boolean;
  onVerify: () => void;
  onResend: () => void;
  onBack: () => void;
}) {
  const { t } = useI18n();
  return (
    <form
      className="auth-form"
      onSubmit={(event) => {
        event.preventDefault();
        onVerify();
      }}
    >
      <span className="eyebrow">
        <IconSparkles size={14} /> {title}
      </span>
      <p className="small muted">
        {t("auth.otpSent")} · <span dir="ltr">{maskPhone(phone)}</span>
      </p>
      <TextField
        label={t("auth.otp")}
        inputDir="ltr"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        placeholder={t("auth.otpPlaceholder")}
        value={code}
        onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
        error={error}
        required
      />
      {debugCode ? (
        <InlineNotice tone="warning" icon={<IconCheck size={17} />}>
          {t("auth.debugCode", { code: debugCode })}
        </InlineNotice>
      ) : null}
      {general ? <InlineNotice tone="danger">{general}</InlineNotice> : null}
      <div className="otp-row">
        <Button type="submit" size="lg" loading={verifying} fullWidth>
          {verifying ? t("auth.verifying") : t("auth.verifyOtp")}
        </Button>
      </div>
      <div className="row row--between">
        <button type="button" className="link-arrow" onClick={onResend} disabled={busy}>
          {t("auth.resendOtp")}
        </button>
        <button type="button" className="link-arrow" onClick={onBack}>
          {t("common.back")}
        </button>
      </div>
    </form>
  );
}

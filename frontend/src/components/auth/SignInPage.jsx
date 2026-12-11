import React, { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, ArrowLeft, MailCheck } from "lucide-react";
import GoogleLoginButton from "./GoogleLoginButton";
import "./SignInPage.css";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const Spinner = () => <span className="sip-spinner" aria-hidden="true" />;

export default function SignInPage({
  logo,
  mode, onModeChange,
  name, onNameChange,
  email, onEmailChange,
  password, onPasswordChange,
  showPass, onToggleShowPass,
  loading, error, notice,
  onSubmit, onForgotPassword, onClearMessages,
  googleEnabled, onGoogleLogin, onGoogleError,
  verify,
}) {
  const isLogin = mode === "login";
  // Sign-in asks for the email first, then the password on the same card.
  const [step, setStep] = useState(() => (email && EMAIL_RE.test(email.trim()) ? "password" : "email"));
  const [emailError, setEmailError] = useState("");
  const passwordRef = useRef(null);
  const showPassword = !isLogin || step === "password";

  useEffect(() => {
    if (isLogin && step === "password") passwordRef.current?.focus();
  }, [isLogin, step]);

  const submit = (e) => {
    e.preventDefault();
    setEmailError("");
    if (isLogin && step === "email") {
      if (!EMAIL_RE.test(email.trim())) { setEmailError("Enter a valid email address."); return; }
      onClearMessages();
      setStep("password");
      return;
    }
    onSubmit(e);
  };

  const switchMode = (next) => {
    onModeChange(next);
    setEmailError("");
    if (next === "login") setStep(EMAIL_RE.test(email.trim()) ? "password" : "email");
  };

  const fieldError = emailError || (!showPassword ? error : "");
  const passwordError = showPassword ? error : "";

  if (verify) {
    return (
      <div className="sip-page">
        <main className="sip-card" aria-labelledby="sip-title">
          <div className="sip-verify-icon" aria-hidden="true"><MailCheck size={26} strokeWidth={1.8} /></div>
          <h1 id="sip-title" className="sip-title">Check your email</h1>
          <p className="sip-sub">We sent a verification link to <strong className="sip-strong">{verify.email || "your email"}</strong>. Open it, then come back here.</p>
          {verify.notice && <p className="sip-msg sip-msg-ok" role="status">{verify.notice}</p>}
          {verify.error && <p className="sip-msg sip-msg-err" role="alert">{verify.error}</p>}
          <button type="button" className="sip-btn sip-btn-primary" onClick={verify.onCheck} disabled={loading} aria-busy={loading}>
            {loading && <Spinner />}{loading ? "Checking…" : "I've verified my email"}
          </button>
          <p className="sip-foot">
            Didn't get it?{" "}
            {verify.resendIn > 0
              ? <span>Resend in {verify.resendIn}s</span>
              : <button type="button" className="sip-link" onClick={verify.onResend} disabled={loading}>Resend the link</button>}
          </p>
          <button type="button" className="sip-link sip-back" onClick={verify.onBack} disabled={loading}>
            <ArrowLeft size={15} aria-hidden="true" /> Use a different email
          </button>
        </main>
      </div>
    );
  }

  return (
    <div className="sip-page">
      <main className="sip-card" aria-labelledby="sip-title">
        <div className="sip-logo">{logo}</div>
        <h1 id="sip-title" className="sip-title">{isLogin ? "Welcome back to VetroAI" : "Create your VetroAI account"}</h1>
        <p className="sip-sub">{isLogin ? "Sign in to continue" : "Free to start. Takes under a minute."}</p>

        {googleEnabled && (
          <>
            <GoogleLoginButton className="sip-btn sip-btn-google" spinner={<Spinner />}
              onLogin={onGoogleLogin} onError={onGoogleError} disabled={loading} />
            <div className="sip-divider" role="separator"><span>or</span></div>
          </>
        )}

        <form className="sip-form" onSubmit={submit} noValidate>
          {!isLogin && (
            <div className="sip-field">
              <label htmlFor="sip-name" className="sip-label">Full name</label>
              <input id="sip-name" className="sip-input" type="text" autoComplete="name" placeholder="Your name"
                value={name} onChange={(e) => onNameChange(e.target.value)} required />
            </div>
          )}

          <div className="sip-field">
            <label htmlFor="sip-email" className="sip-label sip-sr">Email</label>
            <input id="sip-email" className={`sip-input${fieldError ? " is-error" : ""}`} type="email" inputMode="email"
              autoComplete="email" placeholder="Email address" value={email} required autoFocus={isLogin && step === "email"}
              aria-invalid={Boolean(fieldError)} aria-describedby={fieldError ? "sip-email-err" : undefined}
              onChange={(e) => { onEmailChange(e.target.value); if (emailError) setEmailError(""); }} />
            {fieldError && <p id="sip-email-err" className="sip-msg sip-msg-err" role="alert">{fieldError}</p>}
          </div>

          {showPassword && (
            <div className="sip-field">
              <label htmlFor="sip-password" className="sip-label sip-sr">Password</label>
              <div className="sip-pass">
                <input id="sip-password" ref={passwordRef} className={`sip-input${passwordError ? " is-error" : ""}`}
                  type={showPass ? "text" : "password"}
                  autoComplete={isLogin ? "current-password" : "new-password"}
                  placeholder={isLogin ? "Password" : "Password (8+ characters)"}
                  value={password} onChange={(e) => onPasswordChange(e.target.value)} required
                  aria-invalid={Boolean(passwordError)} aria-describedby={passwordError ? "sip-pass-err" : undefined} />
                <button type="button" className="sip-eye" onClick={onToggleShowPass}
                  aria-label={showPass ? "Hide password" : "Show password"} aria-pressed={showPass}>
                  {showPass ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
              {passwordError && <p id="sip-pass-err" className="sip-msg sip-msg-err" role="alert">{passwordError}</p>}
              {isLogin && (
                <div className="sip-forgot-row">
                  <button type="button" className="sip-link" onClick={onForgotPassword} disabled={loading}>Forgot password?</button>
                </div>
              )}
            </div>
          )}

          {notice && <p className="sip-msg sip-msg-ok" role="status">{notice}</p>}

          <button type="submit" className="sip-btn sip-btn-primary" disabled={loading} aria-busy={loading}>
            {loading && <Spinner />}
            {loading ? (isLogin ? "Signing in…" : "Creating account…") : (isLogin ? (step === "email" ? "Continue" : "Sign in") : "Create account")}
          </button>
        </form>

        <p className="sip-foot">
          {isLogin
            ? <>New here? <button type="button" className="sip-link" onClick={() => switchMode("signup")}>Create an account</button></>
            : <>Already have an account? <button type="button" className="sip-link" onClick={() => switchMode("login")}>Sign in</button></>}
        </p>
      </main>
    </div>
  );
}

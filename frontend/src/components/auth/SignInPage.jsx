import React, { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, ArrowLeft, ArrowRight, MailCheck, Mail, Lock, User } from "lucide-react";
import GoogleLoginButton from "./GoogleLoginButton";
import "./SignInPage.css";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const Spinner = () => <span className="sip-spinner" aria-hidden="true" />;

const LogoMark = () => (
  <div className="sip-mark" aria-hidden="true">
    <svg viewBox="12 2 76 96" width="22" height="24">
      <rect x="42" y="8" width="16" height="74" rx="8" fill="#FFFFFF" transform="rotate(-24 50 82)" />
      <rect x="42" y="8" width="16" height="74" rx="8" fill="rgba(255,255,255,0.62)" transform="rotate(24 50 82)" />
    </svg>
  </div>
);

export default function SignInPage({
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
  const [step, setStep] = useState("email");
  const [emailError, setEmailError] = useState("");
  const passwordRef = useRef(null);
  const emailRef = useRef(null);
  const onPasswordStep = isLogin && step === "password";

  useEffect(() => {
    if (onPasswordStep) passwordRef.current?.focus();
  }, [onPasswordStep]);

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

  const changeEmail = () => {
    onClearMessages();
    setStep("email");
    requestAnimationFrame(() => emailRef.current?.focus());
  };

  const switchMode = (next) => {
    onModeChange(next);
    setEmailError("");
    setStep("email");
  };

  const emailFieldError = emailError || (isLogin && step === "email" ? error : "");
  const passwordError = isLogin ? (step === "password" ? error : "") : error;

  if (verify) {
    return (
      <div className="sip-page">
        <div className="sip-wrap">
          <main className="sip-card" aria-labelledby="sip-title">
            <div className="sip-verify-icon" aria-hidden="true"><MailCheck size={24} strokeWidth={1.8} /></div>
            <h1 id="sip-title" className="sip-title">Check your email</h1>
            <p className="sip-sub">We sent a verification link to<br /><strong className="sip-strong">{verify.email || "your email"}</strong></p>
            {verify.notice && <p className="sip-msg sip-msg-ok sip-msg-center" role="status">{verify.notice}</p>}
            {verify.error && <p className="sip-msg sip-msg-err sip-msg-center" role="alert">{verify.error}</p>}
            <button type="button" className="sip-btn sip-btn-primary" onClick={verify.onCheck} disabled={loading} aria-busy={loading}>
              {loading ? <><Spinner />Checking…</> : "I've verified my email"}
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
      </div>
    );
  }

  return (
    <div className="sip-page">
      <div className="sip-wrap">
        <main className="sip-card" aria-labelledby="sip-title">
          <LogoMark />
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
                <div className="sip-control">
                  <User size={17} className="sip-icon" aria-hidden="true" />
                  <input id="sip-name" className="sip-input" type="text" autoComplete="name" placeholder="Your name"
                    value={name} onChange={(e) => onNameChange(e.target.value)} required />
                </div>
              </div>
            )}

            {onPasswordStep ? (
              <div className="sip-chip">
                <span className="sip-chip-avatar" aria-hidden="true">{(email.trim()[0] || "?").toUpperCase()}</span>
                <span className="sip-chip-email" title={email}>{email.trim()}</span>
                <button type="button" className="sip-link sip-chip-change" onClick={changeEmail} aria-label={`Change email (${email.trim()})`}>Change</button>
              </div>
            ) : (
              <div className="sip-field">
                <label htmlFor="sip-email" className="sip-label">Email</label>
                <div className="sip-control">
                  <Mail size={17} className="sip-icon" aria-hidden="true" />
                  <input id="sip-email" ref={emailRef} className={`sip-input${emailFieldError ? " is-error" : ""}`} type="email" inputMode="email"
                    autoComplete="email" placeholder="you@example.com" value={email} required autoFocus
                    aria-invalid={Boolean(emailFieldError)} aria-describedby={emailFieldError ? "sip-email-err" : undefined}
                    onChange={(e) => { onEmailChange(e.target.value); if (emailError) setEmailError(""); }} />
                </div>
                {emailFieldError && <p id="sip-email-err" className="sip-msg sip-msg-err" role="alert">{emailFieldError}</p>}
              </div>
            )}

            {(!isLogin || onPasswordStep) && (
              <div className={`sip-field${onPasswordStep ? " sip-reveal" : ""}`}>
                <label htmlFor="sip-password" className="sip-label">Password</label>
                <div className="sip-control">
                  <Lock size={17} className="sip-icon" aria-hidden="true" />
                  <input id="sip-password" ref={passwordRef} className={`sip-input sip-input-pass${passwordError ? " is-error" : ""}`}
                    type={showPass ? "text" : "password"}
                    autoComplete={isLogin ? "current-password" : "new-password"}
                    placeholder={isLogin ? "Enter your password" : "At least 8 characters"}
                    value={password} onChange={(e) => onPasswordChange(e.target.value)} required
                    aria-invalid={Boolean(passwordError)} aria-describedby={passwordError ? "sip-pass-err" : undefined} />
                  <button type="button" className="sip-eye" onClick={onToggleShowPass}
                    aria-label={showPass ? "Hide password" : "Show password"}>
                    {showPass ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                  </button>
                </div>
                {passwordError && <p id="sip-pass-err" className="sip-msg sip-msg-err" role="alert">{passwordError}</p>}
                {isLogin && (
                  <div className="sip-forgot-row">
                    <button type="button" className="sip-link sip-link-sm" onClick={onForgotPassword} disabled={loading}>Forgot password?</button>
                  </div>
                )}
              </div>
            )}

            {notice && <p className="sip-msg sip-msg-ok" role="status">{notice}</p>}

            <button type="submit" className="sip-btn sip-btn-primary" disabled={loading} aria-busy={loading}>
              {loading
                ? <><Spinner />{isLogin ? "Signing in…" : "Creating account…"}</>
                : <>{isLogin ? (step === "email" ? "Continue" : "Sign in") : "Create account"}<ArrowRight size={17} className="sip-arrow" aria-hidden="true" /></>}
            </button>
          </form>

          <p className="sip-foot">
            {isLogin
              ? <>New here? <button type="button" className="sip-link" onClick={() => switchMode("signup")}>Create an account</button></>
              : <>Already have an account? <button type="button" className="sip-link" onClick={() => switchMode("login")}>Sign in</button></>}
          </p>
        </main>
        <p className="sip-legal">By continuing you agree to use VetroAI responsibly.</p>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import axios from "axios";
import { ArrowRight, BriefcaseBusiness, Building2, Check, CheckCircle2, CircleAlert, Eye, EyeOff, Github, Loader2, LockKeyhole, Mail, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import { Link, Navigate } from "react-router-dom";
import LogoMark from "@/components/LogoMark";
import ResendVerificationForm from "@/components/ResendVerificationForm";
import AuthCardDisintegration from "@/components/AuthCardDisintegration";
import { useAuth } from "@/contexts/AuthContext";
import { api, errorMessage } from "@/services/api";
import { roleHome } from "@/utils/profile";
import { RegisterForm, registerSchema } from "@/utils/validation";

export default function Register() {
  const { user, register: signUp } = useAuth();
  const [serverError, setServerError] = useState("");
  const [emailConflict, setEmailConflict] = useState(false);
  const [registration, setRegistration] = useState<{ email: string; message: string; emailSent: boolean } | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submissionFailed, setSubmissionFailed] = useState(false);
  const [disintegrating, setDisintegrating] = useState(false);
  const [tiltEnabled, setTiltEnabled] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const pendingRegistrationRef = useRef<{ email: string; message: string; emailSent: boolean } | null>(null);
  const oauthBase = `${(api.defaults.baseURL ?? "").replace(/\/$/, "")}/auth/oauth`;
  const saveOAuthPreference = () => sessionStorage.setItem("jobbridge_oauth_remember", "true");
  const { register, handleSubmit, watch, setError, formState: { errors, isSubmitting, isValid } } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { role: "job_seeker", companyName: "", website: "" },
    mode: "onTouched",
    reValidateMode: "onChange",
    shouldFocusError: false,
  });
  const role = watch("role") ?? "job_seeker";
  const password = watch("password") ?? "";
  const confirmPassword = watch("confirmPassword") ?? "";

  useEffect(() => {
    const query = window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    const update = () => setTiltEnabled(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  function handleCardPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!tiltEnabled || !cardRef.current) return;
    const bounds = cardRef.current.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - 0.5;
    const y = (event.clientY - bounds.top) / bounds.height - 0.5;
    cardRef.current.style.setProperty("--signup-tilt-x", `${-y * 2.4}deg`);
    cardRef.current.style.setProperty("--signup-tilt-y", `${x * 2.8}deg`);
    cardRef.current.style.setProperty("--signup-glare-x", `${(x + 0.5) * 100}%`);
    cardRef.current.style.setProperty("--signup-glare-y", `${(y + 0.5) * 100}%`);
  }

  function resetCardTilt() {
    if (!cardRef.current) return;
    cardRef.current.style.setProperty("--signup-tilt-x", "0deg");
    cardRef.current.style.setProperty("--signup-tilt-y", "0deg");
  }

  if (user) return <Navigate to={roleHome(user.role)} replace />;

  async function onSubmit(v: RegisterForm) {
    setServerError("");
    try {
      const result = await signUp({
        name: v.name,
        email: v.email,
        password: v.password,
        role: v.role,
        ...(v.role === "recruiter" ? { companyName: v.companyName } : {}),
        website: v.website,
      });
      pendingRegistrationRef.current = { email: v.email, message: result.message, emailSent: result.emailSent };
      setDisintegrating(true);
    } catch (e) {
      setSubmissionFailed(true);
      if (axios.isAxiosError(e)) {
        const status = e.response?.status;
        const response = e.response?.data as { message?: string; errors?: { field?: string; message?: string }[] } | undefined;
        if (status === 400 && Array.isArray(response?.errors)) {
          const validFields = new Set(["name", "email", "password", "confirmPassword", "companyName"]);
          response.errors.forEach(({ field, message }) => {
            if (field && message && validFields.has(field)) setError(field as keyof RegisterForm, { type: "server", message });
          });
          setServerError("Please check the highlighted details and try again.");
        } else if (status === 409) { setEmailConflict(true); setServerError("An account with this email already exists. "); }
        else if (status === 429) setServerError("Too many attempts. Please wait a little and try again.");
        else if (status && status >= 500) setServerError("We couldn't create your account right now. Please try again shortly.");
        else setServerError(errorMessage(e));
      } else setServerError(errorMessage(e));
    }
  }

  function finishRegistrationTransition() {
    if (pendingRegistrationRef.current) setRegistration(pendingRegistrationRef.current);
    pendingRegistrationRef.current = null;
    setDisintegrating(false);
  }

  return (
    <section className="auth-login-page auth-register-page">
      <div className="signup-surreal-scene" aria-hidden="true">
        <span className="signup-scene-orb signup-scene-orb--one" />
        <span className="signup-scene-orb signup-scene-orb--two" />
        <span className="signup-scene-arch"><Sparkles /><small>New beginnings</small></span>
        <span className="signup-scene-token signup-scene-token--key"><ShieldCheck /></span>
        <span className="signup-scene-token signup-scene-token--case"><BriefcaseBusiness /></span>
      </div>
      <div className="auth-login-layout auth-register-layout">
        <div ref={cardRef} onPointerMove={handleCardPointerMove} onPointerLeave={resetCardTilt} className={`auth-login-card auth-register-card signup-tilt-card${submissionFailed ? " is-shaking" : ""}${disintegrating ? " auth-card--disintegrating" : ""}`}>
          <div className="relative z-10">
            <Link to="/" className="auth-login-card-brand"><LogoMark className="h-9 w-9" /><span>Job<span>Bridge</span></span></Link>
            <div className="auth-login-intro auth-register-intro">
              <h1 className="text-xl font-bold tracking-tight text-ink">Create your account</h1>
              <p className="mt-1 text-sm text-ink-soft">Start your next career chapter with JobBridge.</p>
            </div>

            {registration ? (
              <div className="auth-register-success" role="status">
                <span className="auth-register-success-mark signup-success-check"><CheckCircle2 aria-hidden="true" /></span>
                <p className="auth-login-kicker">You’re almost there</p>
                <h2>Check your email</h2>
                <p className="auth-register-success-copy">{registration.message}</p>
                <p className="auth-register-success-email">{registration.email}</p>
                {!registration.emailSent && <p className="auth-register-delivery-note">Email delivery is unavailable right now. Your account is saved; you can request another verification email later.</p>}
                <ResendVerificationForm initialEmail={registration.email} cooldownSeconds={30} />
                <Link to="/login" className="auth-register-back-link">Back to log in <ArrowRight size={15} aria-hidden="true" /></Link>
              </div>
            ) : (
              <>
                <form onSubmit={handleSubmit(onSubmit, () => setSubmissionFailed(true))} onChange={() => { setSubmissionFailed(false); setEmailConflict(false); }} noValidate className="auth-register-form">
                  {serverError && <p role="alert" aria-live="polite" className="auth-register-server-error">{serverError}{emailConflict && <Link to="/login" className="font-bold underline">Log in</Link>}</p>}
                  <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className="signup-honeypot" {...register("website")} />

                  <fieldset className="auth-register-role-picker">
                    <legend>Choose your account type</legend>
                    <div className="auth-register-role-grid">
                      {([['job_seeker', 'Job seeker', 'Find work that fits you', UserRound], ['recruiter', 'Recruiter', 'Build your team', Building2]] as const).map(([value, label, detail, Icon]) => (
                        <label key={value} className="auth-register-role-card signup-role-card">
                          <input type="radio" value={value} aria-label={label} {...register("role")} />
                          <span className="signup-role-icon"><Icon size={17} aria-hidden="true" /></span>
                          <span className="signup-role-copy"><strong>{label}</strong><small>{detail}</small></span>
                          <span className="signup-role-selected"><Check size={13} aria-hidden="true" /></span>
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <div className="auth-register-field-wrap">
                    <label htmlFor="name" className="sr-only">Full name</label>
                    <div className={`auth-login-field auth-register-field${errors.name ? " is-invalid" : ""}`}>
                      <UserRound aria-hidden="true" />
                      <input id="name" autoComplete="name" placeholder="Full name" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "name-error" : undefined} {...register("name")} />
                    </div>
                    {errors.name && <p id="name-error" role="alert" className="auth-login-validation-error"><CircleAlert size={13} aria-hidden="true" />{errors.name.message}</p>}
                  </div>

                  {role === "recruiter" && <div className="signup-role-fields is-recruiter" key={role}>
                        <div className="auth-register-field-wrap">
                          <label htmlFor="companyName" className="sr-only">Company name</label>
                          <div className={`auth-login-field auth-register-field${errors.companyName ? " is-invalid" : ""}`}>
                            <Building2 aria-hidden="true" />
                            <input id="companyName" autoComplete="organization" maxLength={120} placeholder="Company name" aria-invalid={Boolean(errors.companyName)} aria-describedby={errors.companyName ? "company-name-error" : undefined} {...register("companyName")} />
                          </div>
                          {errors.companyName && <p id="company-name-error" role="alert" className="auth-login-validation-error"><CircleAlert size={13} aria-hidden="true" />{errors.companyName.message}</p>}
                        </div>
                    </div>}

                  <div className="auth-register-field-wrap">
                    <label htmlFor="email" className="sr-only">Email address</label>
                    <div className={`auth-login-field auth-register-field${errors.email ? " is-invalid" : ""}`}>
                      <Mail aria-hidden="true" />
                      <input id="email" type="email" autoComplete="email" placeholder="Email address" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "email-error" : undefined} {...register("email")} />
                    </div>
                    {errors.email && <p id="email-error" role="alert" className="auth-login-validation-error"><CircleAlert size={13} aria-hidden="true" />{errors.email.message}</p>}
                  </div>

                  <div className="auth-register-field-wrap">
                    <label htmlFor="password" className="sr-only">Password</label>
                    <div className="auth-login-field auth-register-field">
                      <LockKeyhole aria-hidden="true" />
                      <input id="password" type={showPassword ? "text" : "password"} maxLength={8} autoComplete="new-password" placeholder="Password (8 characters)" aria-invalid={Boolean(errors.password)} {...register("password")} />
                      <button type="button" onClick={() => setShowPassword((shown) => !shown)} aria-label={showPassword ? "Hide password" : "Show password"}>
                        {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                      </button>
                    </div>
                  </div>

                  <div className="auth-register-field-wrap">
                    <label htmlFor="confirmPassword" className="sr-only">Confirm password</label>
                    <div className={`auth-login-field auth-register-field${errors.confirmPassword ? " is-invalid" : ""}`}>
                      <LockKeyhole aria-hidden="true" />
                      <input id="confirmPassword" type={showConfirmPassword ? "text" : "password"} maxLength={8} autoComplete="new-password" placeholder="Confirm password" aria-invalid={Boolean(errors.confirmPassword)} aria-describedby={`confirm-password-match${errors.confirmPassword ? " confirm-password-error" : ""}`} {...register("confirmPassword")} />
                      <button type="button" onClick={() => setShowConfirmPassword((shown) => !shown)} aria-label={showConfirmPassword ? "Hide password" : "Show password"}>
                        {showConfirmPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                      </button>
                    </div>
                    <p id="confirm-password-match" className={`signup-match-message${confirmPassword && confirmPassword === password ? " is-matched" : ""}`} aria-live="polite">{confirmPassword ? confirmPassword === password ? "Passwords match" : "Passwords do not match yet" : " "}</p>
                    {errors.confirmPassword && <p id="confirm-password-error" role="alert" className="auth-login-validation-error"><CircleAlert size={13} aria-hidden="true" />{errors.confirmPassword.message}</p>}
                  </div>

                  <button className="auth-login-submit auth-register-submit" disabled={isSubmitting || !isValid || disintegrating} aria-busy={isSubmitting}>
                    {isSubmitting ? <><Loader2 size={16} className="animate-spin" aria-hidden="true" /> Creating account…</> : <>Create account <ArrowRight size={16} aria-hidden="true" /></>}
                  </button>
                  <p className="signup-trust-note"><ShieldCheck size={13} aria-hidden="true" /> Your account details stay protected</p>
                </form>

                <div className="auth-login-divider auth-register-divider"><span />OR<span /></div>
                <div className="auth-login-providers auth-register-providers">
                  <a href={`${oauthBase}/google`} onClick={saveOAuthPreference}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.31v2.77h3.57c2.08-1.92 3.27-4.75 3.27-8.09Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.99.66-2.25 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.15v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.15a11 11 0 0 0 0 9.88l3.69-2.84Z"/><path fill="#EA4335" d="M12 5.36c1.62 0 3.07.56 4.21 1.64l3.15-3.15C17.45 2.08 14.97 1 12 1a11 11 0 0 0-9.85 6.06l3.69 2.84C6.71 7.29 9.14 5.36 12 5.36Z"/></svg>
                    Continue with Google
                  </a>
                  <a href={`${oauthBase}/github`} onClick={saveOAuthPreference}><Github size={18} aria-hidden="true" />Continue with GitHub</a>
                </div>
                <p className="auth-login-footer auth-register-footer">Already have an account? <Link to="/login">Log in</Link></p>
                <p className="auth-register-secure"><ShieldCheck size={13} aria-hidden="true" /> Your account details stay protected</p>
              </>
            )}
          </div>
        </div>
      </div>
      <AuthCardDisintegration active={disintegrating} targetRef={cardRef} onComplete={finishRegistrationTransition} />
    </section>
  );
}

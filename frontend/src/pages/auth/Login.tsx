import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, BriefcaseBusiness, CircleAlert, Eye, EyeOff, FileText, Github, LockKeyhole, Mail, TrendingUp } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import LogoMark from "@/components/LogoMark";
import ResendVerificationForm from "@/components/ResendVerificationForm";
import AuthCardDisintegration from "@/components/AuthCardDisintegration";
import { api, errorMessage } from "@/services/api";
import { allowedReturnPath, roleHome } from "@/utils/profile";
import { LoginForm, loginSchema } from "@/utils/validation";

// React DOM 18 requires the lowercase HTML spelling for fetch priority.
const loginHeroImagePriority = { fetchpriority: "high" };

export default function Login() {
  const { login, setGuestRedirectDeferred } = useAuth();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [searchParams] = useSearchParams();
  const [serverError, setServerError] = useState("");
  const [verificationEmail, setVerificationEmail] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [disintegrating, setDisintegrating] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const destinationRef = useRef<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  useEffect(() => () => setGuestRedirectDeferred(false), [setGuestRedirectDeferred]);

  async function onSubmit(v: LoginForm) {
    setServerError("");
    setGuestRedirectDeferred(true);
    try {
      const u = await login(v.email, v.password, rememberMe);
      destinationRef.current = allowedReturnPath(from, u.role) ?? roleHome(u.role);
      setDisintegrating(true);
    } catch (e) {
      setGuestRedirectDeferred(false);
      setServerError(errorMessage(e));
      const code = axios.isAxiosError(e) ? (e.response?.data as { details?: { code?: string } } | undefined)?.details?.code : undefined;
      setVerificationEmail(code === "EMAIL_NOT_VERIFIED" ? v.email : "");
    }
  }

  const finishLoginTransition = useCallback(() => {
    const destination = destinationRef.current;
    setGuestRedirectDeferred(false);
    if (destination) navigate(destination, { replace: true });
  }, [navigate, setGuestRedirectDeferred]);

  const oauthError = searchParams.get("oauthError");
  const oauthErrorMessage = oauthError === "google_not_configured" || oauthError === "github_not_configured"
    ? "Google and GitHub sign-in need provider credentials to be configured on the server."
    : oauthError === "cancelled"
      ? "Sign-in was cancelled. You can try again whenever you're ready."
      : oauthError === "blocked"
        ? "This account has been blocked. Please contact support."
        : oauthError
          ? "We couldn't sign you in with that provider. Please try again."
          : "";
  const oauthBase = `${(api.defaults.baseURL ?? "").replace(/\/$/, "")}/auth/oauth`;
  const saveOAuthPreference = () => sessionStorage.setItem("jobbridge_oauth_remember", String(rememberMe));

  return (
    <section className="auth-login-page">
      <div className="auth-login-layout">
        <aside className="auth-login-story">
          <div className="auth-login-story-copy"><p className="auth-login-story-eyebrow">Your next chapter starts here</p><h2>Find Your Dream Career</h2><p>Connect with opportunities. Build your future.</p></div>
          <div className="auth-login-artwork"><picture><source type="image/webp" srcSet="/signup-career-journey-480.webp 480w, /signup-career-journey-800.webp 800w, /signup-career-journey-1200.webp 1200w, /signup-career-journey-1536.webp 1536w" sizes="(max-width: 900px) calc(100vw - 2.7rem), 650px" /><img {...loginHeroImagePriority} src="/signup-career-journey-800.webp" width={1536} height={1024} decoding="async" alt="A professional heading toward a brighter career in a modern city" /></picture><span className="auth-career-float auth-career-float--resume"><FileText aria-hidden /><span><strong>Resume ready</strong><small>Stand out to employers</small></span></span><span className="auth-career-float auth-career-float--job"><BriefcaseBusiness aria-hidden /><span><strong>New opportunity</strong><small>Matched to your skills</small></span></span><span className="auth-career-float auth-career-float--growth"><TrendingUp aria-hidden /><span><strong>Career growth</strong><small>Your next step awaits</small></span></span></div>
          <p className="auth-login-story-foot">One bridge between your skills and what’s next.</p>
        </aside>
        <div ref={cardRef} className={`auth-login-card${disintegrating ? " auth-card--disintegrating" : ""}`}>
        <div className="relative z-10">
        <Link to="/" className="auth-login-card-brand"><LogoMark className="h-9 w-9" /><span>Job<span>Bridge</span></span></Link>
        <div className="auth-login-intro mt-5 text-center">
          <p className="auth-login-kicker">Welcome back</p>
          <h1 className="text-xl font-bold tracking-tight text-ink">Sign in to JobBridge</h1>
          <p className="mt-1 text-sm text-ink-soft">Continue your journey to the next opportunity.</p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-3">
          {(serverError || oauthErrorMessage) && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{serverError || oauthErrorMessage}</p>}
          <div>
            <label htmlFor="email" className="sr-only">Email address</label>
            <div className={`auth-login-field flex items-center gap-3 rounded-xl border bg-white/45 px-3.5 transition focus-within:ring-2 focus-within:ring-bridge/30 ${errors.email ? "border-red-400" : "border-line"}`}>
              <Mail className="h-[18px] w-[18px] shrink-0 text-ink-soft" aria-hidden="true" />
              <input id="email" type="email" autoComplete="email" placeholder="Email address" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "email-error" : undefined} className="h-12 w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-soft/70" {...register("email")} />
            </div>
            {errors.email && <p id="email-error" role="alert" className="auth-login-validation-error"><CircleAlert size={13} aria-hidden="true" />{errors.email.message}</p>}
          </div>
          <div>
            <label htmlFor="password" className="sr-only">Password</label>
            <div className={`auth-login-field flex items-center gap-3 rounded-xl border bg-white/45 px-3.5 transition focus-within:ring-2 focus-within:ring-bridge/30 ${errors.password ? "border-red-400" : "border-line"}`}>
              <LockKeyhole className="h-[18px] w-[18px] shrink-0 text-ink-soft" aria-hidden="true" />
              <input id="password" type={showPassword ? "text" : "password"} maxLength={8} autoComplete="current-password" placeholder="Password" aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? "password-error" : undefined} className="h-12 w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-soft/70" {...register("password")} />
              <button type="button" onClick={() => setShowPassword((shown) => !shown)} className="rounded p-1 text-ink-soft hover:text-ink" aria-label={showPassword ? "Hide password" : "Show password"}>
                {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            {errors.password && <p id="password-error" role="alert" className="auth-login-validation-error"><CircleAlert size={13} aria-hidden="true" />{errors.password.message}</p>}
          </div>

          <div className="flex items-center justify-between pt-0.5 text-xs font-medium">
            <label className="flex cursor-pointer items-center gap-2 text-ink-soft">
              <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} className="h-4 w-4 rounded border-line accent-bridge" />
              Remember me
            </label>
            <Link to="/forgot-password" className="text-bridge hover:text-bridge-dark hover:underline">Forgot password?</Link>
          </div>
          <button className="auth-login-submit flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-bridge-dark to-bridge text-sm font-bold text-white shadow-md shadow-bridge/20 transition hover:from-bridge-dark hover:to-bridge-dark disabled:opacity-60" disabled={isSubmitting || disintegrating}>
            {isSubmitting ? "Logging in…" : <>Log in <ArrowRight className="h-4 w-4" aria-hidden="true" /></>}
          </button>
        </form>
        {verificationEmail && <ResendVerificationForm initialEmail={verificationEmail} />}

        <div className="auth-login-divider my-5 flex items-center gap-3 text-xs font-medium text-ink-soft"><span className="h-px flex-1 bg-line" />OR<span className="h-px flex-1 bg-line" /></div>
        <div className="auth-login-providers grid grid-cols-2 gap-2">
          <a href={`${oauthBase}/google`} onClick={saveOAuthPreference} className="flex h-10 items-center justify-center gap-2 rounded-lg border border-line bg-white/70 px-2 text-xs font-medium text-ink transition hover:border-bridge hover:bg-bridge-tint">
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.31v2.77h3.57c2.08-1.92 3.27-4.75 3.27-8.09Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.99.66-2.25 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.15v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.15a11 11 0 0 0 0 9.88l3.69-2.84Z"/><path fill="#EA4335" d="M12 5.36c1.62 0 3.07.56 4.21 1.64l3.15-3.15C17.45 2.08 14.97 1 12 1a11 11 0 0 0-9.85 6.06l3.69 2.84C6.71 7.29 9.14 5.36 12 5.36Z"/></svg>
            Continue with Google
          </a>
          <a href={`${oauthBase}/github`} onClick={saveOAuthPreference} className="flex h-10 items-center justify-center gap-2 rounded-lg border border-line bg-white/70 px-2 text-xs font-medium text-ink transition hover:border-bridge hover:bg-bridge-tint">
            <Github className="h-5 w-5 text-ink" aria-hidden="true" /> Continue with GitHub
          </a>
        </div>

        <p className="auth-login-footer mt-6 text-center text-xs text-ink-soft">New to JobBridge? <Link to="/register" className="ml-1 font-bold text-bridge hover:text-bridge-dark hover:underline">Create an account</Link></p>
        </div>
        </div>
      </div>
      <AuthCardDisintegration active={disintegrating} targetRef={cardRef} onComplete={finishLoginTransition} />
    </section>
  );
}

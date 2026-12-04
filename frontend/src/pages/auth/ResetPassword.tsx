import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { z } from "zod";
import LogoMark from "@/components/LogoMark";
import { useToast } from "@/contexts/ToastContext";
import { errorMessage } from "@/services/api";
import { resetPasswordRequest } from "@/services/authService";
import { resetSchema } from "@/utils/validation";

type Form = z.infer<typeof resetSchema>;

export default function ResetPassword() {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [serverError, setServerError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(resetSchema) });

  async function onSubmit(v: Form) {
    setServerError("");
    try {
      await resetPasswordRequest(token, v.password);
      toast.success("Password updated. Log in with your new password.");
      navigate("/login", { replace: true });
    } catch (e) { setServerError(errorMessage(e)); }
  }

  return (
    <section className="relative isolate flex min-h-[calc(100vh-8rem)] items-center justify-center bg-gradient-to-br from-bridge-tint via-white to-bridge-tint/70 px-4 py-8 sm:py-10">
      <div className="pointer-events-none absolute left-[8%] top-[12%] -z-10 h-40 w-40 rounded-full bg-bridge/10 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute bottom-[10%] right-[8%] -z-10 h-48 w-48 rounded-full bg-bridge/10 blur-3xl" aria-hidden="true" />
      <div className="relative w-full max-w-[420px] overflow-hidden rounded-2xl border border-white/90 bg-white/95 px-5 py-6 shadow-2xl shadow-ink/10 backdrop-blur-xl sm:px-7">
        <div className="pointer-events-none absolute right-0 top-0 h-16 w-16 rounded-bl-[4rem] bg-gradient-to-bl from-bridge-tint to-bridge-tint/10" aria-hidden="true" />
        <div className="pointer-events-none absolute bottom-0 left-0 h-14 w-14 rounded-tr-[3.5rem] bg-gradient-to-tr from-bridge-tint to-bridge-tint/10" aria-hidden="true" />

        <div className="relative z-10">
          <div className="flex items-center justify-center gap-2.5">
            <LogoMark className="h-10 w-10 shrink-0" />
            <span className="text-[1.8rem] font-extrabold tracking-tight text-ink">Job<span className="text-bridge">Bridge</span></span>
          </div>

          <div className="mt-5 text-center">
            <h1 className="text-xl font-bold tracking-tight text-ink">Choose a new password</h1>
            <p className="mt-1 text-sm text-ink-soft">Create a secure password for your account.</p>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-3">
            {serverError && (
              <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
                {serverError} <Link to="/forgot-password" className="font-semibold underline">Request a new link</Link>
              </p>
            )}
            <div>
              <label htmlFor="password" className="sr-only">New password</label>
              <div className={`flex items-center gap-3 rounded-xl border bg-white/70 px-3.5 transition focus-within:ring-2 focus-within:ring-bridge/30 ${errors.password ? "border-red-400" : "border-line"}`}>
                <LockKeyhole className="h-[18px] w-[18px] shrink-0 text-ink-soft" aria-hidden="true" />
                <input id="password" type={showPassword ? "text" : "password"} maxLength={8} autoComplete="new-password" placeholder="New password" aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? "password-error" : "password-hint"} className="h-12 w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-soft/70" {...register("password")} />
                <button type="button" onClick={() => setShowPassword((shown) => !shown)} className="rounded p-1 text-ink-soft hover:text-ink" aria-label={showPassword ? "Hide password" : "Show password"}>
                  {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
              {errors.password
                ? <p id="password-error" role="alert" className="mt-1 text-xs font-medium text-red-700">{errors.password.message}</p>
                : <p id="password-hint" className="mt-1 text-xs text-ink-soft">At least 8 characters with a letter, number and symbol.</p>}
            </div>
            <div>
              <label htmlFor="confirmPassword" className="sr-only">Confirm new password</label>
              <div className={`flex items-center gap-3 rounded-xl border bg-white/70 px-3.5 transition focus-within:ring-2 focus-within:ring-bridge/30 ${errors.confirmPassword ? "border-red-400" : "border-line"}`}>
                <LockKeyhole className="h-[18px] w-[18px] shrink-0 text-ink-soft" aria-hidden="true" />
                <input id="confirmPassword" type={showConfirmPassword ? "text" : "password"} maxLength={8} autoComplete="new-password" placeholder="Confirm new password" aria-invalid={Boolean(errors.confirmPassword)} aria-describedby={errors.confirmPassword ? "confirmPassword-error" : undefined} className="h-12 w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-soft/70" {...register("confirmPassword")} />
                <button type="button" onClick={() => setShowConfirmPassword((shown) => !shown)} className="rounded p-1 text-ink-soft hover:text-ink" aria-label={showConfirmPassword ? "Hide password" : "Show password"}>
                  {showConfirmPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
              {errors.confirmPassword && <p id="confirmPassword-error" role="alert" className="mt-1 text-xs font-medium text-red-700">{errors.confirmPassword.message}</p>}
            </div>
            <button className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-bridge-dark to-bridge text-sm font-bold text-white shadow-md shadow-bridge/20 transition hover:from-bridge-dark hover:to-bridge-dark disabled:opacity-60" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : <>Update password <ArrowRight className="h-4 w-4" aria-hidden="true" /></>}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-ink-soft"><Link to="/login" className="font-bold text-bridge hover:text-bridge-dark hover:underline">Back to log in</Link></p>
        </div>
      </div>
    </section>
  );
}

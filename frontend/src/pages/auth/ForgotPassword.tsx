import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Mail } from "lucide-react";
import { Link } from "react-router-dom";
import { z } from "zod";
import LogoMark from "@/components/LogoMark";
import { errorMessage } from "@/services/api";
import { forgotPasswordRequest } from "@/services/authService";
import { forgotSchema } from "@/utils/validation";

export default function ForgotPassword() {
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof forgotSchema>>({ resolver: zodResolver(forgotSchema) });

  async function onSubmit(v: z.infer<typeof forgotSchema>) {
    setServerError("");
    try { await forgotPasswordRequest(v.email); setDone(true); } catch (e) { setServerError(errorMessage(e)); }
  }

  return (
    <section className="relative isolate flex min-h-[calc(100vh-8rem)] items-center justify-center bg-gradient-to-br from-bridge-tint via-white to-bridge-tint/70 px-4 py-8 sm:py-10">
      <div className="pointer-events-none absolute left-[8%] top-[12%] -z-10 h-40 w-40 rounded-full bg-bridge/10 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute bottom-[10%] right-[8%] -z-10 h-48 w-48 rounded-full bg-bridge/10 blur-3xl" aria-hidden="true" />
      <div className="relative w-full max-w-[440px] overflow-hidden rounded-2xl border border-white/90 bg-white/95 px-5 py-7 shadow-2xl shadow-ink/10 backdrop-blur-xl sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute right-0 top-0 h-16 w-16 rounded-bl-[4rem] bg-gradient-to-bl from-bridge-tint to-bridge-tint/10" aria-hidden="true" />
        <div className="pointer-events-none absolute bottom-0 left-0 h-14 w-14 rounded-tr-[3.5rem] bg-gradient-to-tr from-bridge-tint to-bridge-tint/10" aria-hidden="true" />

        <div className="relative z-10">
          <div className="flex items-center justify-center gap-2.5">
            <LogoMark className="h-10 w-10 shrink-0" />
            <span className="text-[1.8rem] font-extrabold tracking-tight text-ink">Job<span className="text-bridge">Bridge</span></span>
          </div>

          <div className="mt-5 text-center">
            <h1 className="text-xl font-bold tracking-tight text-ink">Forgot your password?</h1>
            <p className="mt-1 text-sm text-ink-soft">Enter your email and we&apos;ll send you a reset link.</p>
          </div>

          {done ? (
            <div role="status" className="mt-6 rounded-xl border border-bridge/20 bg-bridge-tint/60 p-4 text-center text-sm leading-6 text-ink">
              If an account exists for that email, a reset link is on its way. The link expires in 1 hour.
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-4">
              {serverError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{serverError}</p>}
              <div>
                <label htmlFor="email" className="sr-only">Email address</label>
                <div className={`flex items-center gap-3 rounded-xl border bg-white/70 px-3.5 transition focus-within:ring-2 focus-within:ring-bridge/30 ${errors.email ? "border-red-400" : "border-line"}`}>
                  <Mail className="h-[18px] w-[18px] shrink-0 text-ink-soft" aria-hidden="true" />
                  <input id="email" type="email" autoComplete="email" placeholder="Email address" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "email-error" : undefined} className="h-12 w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-soft/70" {...register("email")} />
                </div>
                {errors.email && <p id="email-error" role="alert" className="mt-1 text-xs font-medium text-red-700">{errors.email.message}</p>}
              </div>
              <button className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-bridge-dark to-bridge text-sm font-bold text-white shadow-md shadow-bridge/20 transition hover:from-bridge-dark hover:to-bridge-dark disabled:opacity-60" disabled={isSubmitting}>
                {isSubmitting ? "Sending…" : <>Send reset link <ArrowRight className="h-4 w-4" aria-hidden="true" /></>}
              </button>
            </form>
          )}

          <p className="mt-6 text-center text-xs text-ink-soft"><Link to="/login" className="font-bold text-bridge hover:text-bridge-dark hover:underline">Back to log in</Link></p>
        </div>
      </div>
    </section>
  );
}

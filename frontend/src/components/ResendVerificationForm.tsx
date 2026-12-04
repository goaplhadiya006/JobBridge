import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Loader2, Mail } from "lucide-react";
import { errorMessage } from "@/services/api";
import { resendVerificationRequest } from "@/services/authService";

export default function ResendVerificationForm({ initialEmail = "", cooldownSeconds = 60 }: { initialEmail?: string; cooldownSeconds?: number }) {
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    if (!cooldownUntil) return;
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || secondsLeft > 0) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await resendVerificationRequest(email.trim());
      setMessage(result.message);
      setCooldownUntil(Date.now() + cooldownSeconds * 1000);
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="mt-5 space-y-3" noValidate>
      <label htmlFor="resend-email" className="block text-sm font-semibold">Resend verification email</label>
      <div className="flex items-center gap-3 rounded-xl border border-line bg-white px-3.5 focus-within:ring-2 focus-within:ring-bridge/30">
        <Mail className="h-[18px] w-[18px] shrink-0 text-ink-soft" aria-hidden="true" />
        <input id="resend-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email address" className="h-11 w-full bg-transparent text-sm outline-none" />
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-bridge-tint p-3 text-sm text-bridge-dark">{message}</p>}
      <button className="btn-primary w-full" disabled={busy || secondsLeft > 0 || !email.trim()}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
        {busy ? "Sending…" : secondsLeft ? `Try again in ${secondsLeft}s` : "Send verification email"}
      </button>
    </form>
  );
}

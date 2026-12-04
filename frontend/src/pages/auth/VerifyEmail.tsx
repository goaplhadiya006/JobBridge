import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { CheckCircle2, Loader2, MailCheck } from "lucide-react";
import { Link } from "react-router-dom";
import LogoMark from "@/components/LogoMark";
import ResendVerificationForm from "@/components/ResendVerificationForm";
import { errorMessage } from "@/services/api";
import { verifyEmailRequest } from "@/services/authService";

type Result = "loading" | "success" | "already" | "expired" | "invalid" | "missing" | "error";

export default function VerifyEmail() {
  const [result, setResult] = useState<Result>("loading");
  const [message, setMessage] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
    // The fragment never reaches the web server. Remove it from browser history before making the API request.
    window.history.replaceState(null, document.title, `${window.location.pathname}${window.location.search}`);
    if (!token) { setResult("missing"); return; }
    verifyEmailRequest(token).then((response) => {
      setMessage(response.message);
      setResult("success");
    }).catch((err: unknown) => {
      const code = axios.isAxiosError(err) ? (err.response?.data as { details?: { code?: string } } | undefined)?.details?.code : undefined;
      if (code === "EMAIL_VERIFICATION_EXPIRED") setResult("expired");
      else if (code === "EMAIL_VERIFICATION_INVALID") setResult("invalid");
      else if (code === "EMAIL_ALREADY_VERIFIED") setResult("already");
      else { setMessage(errorMessage(err)); setResult("error"); }
    });
  }, []);

  const complete = result === "success" || result === "already";
  const title = result === "loading" ? "Verifying your email…"
    : result === "success" ? "Email verified"
      : result === "already" ? "Email already verified"
        : result === "expired" ? "This link has expired"
          : result === "invalid" ? "This link is not valid"
            : result === "missing" ? "Verification link missing" : "We couldn't verify this email";

  return (
    <section className="flex min-h-[calc(100vh-8rem)] items-center justify-center bg-gradient-to-br from-bridge-tint via-white to-bridge-tint/70 px-4 py-8">
      <div className="w-full max-w-[460px] rounded-2xl border border-line bg-white p-6 shadow-xl sm:p-8">
        <div className="flex items-center justify-center gap-2.5"><LogoMark className="h-10 w-10" /><span className="text-2xl font-extrabold">Job<span className="text-bridge">Bridge</span></span></div>
        <div className="mt-6 text-center">
          {result === "loading" ? <Loader2 className="mx-auto h-8 w-8 animate-spin text-bridge" aria-hidden="true" /> : complete ? <CheckCircle2 className="mx-auto h-8 w-8 text-bridge" aria-hidden="true" /> : <MailCheck className="mx-auto h-8 w-8 text-bridge" aria-hidden="true" />}
          <h1 className="mt-3 text-xl font-bold">{title}</h1>
          {result === "loading" && <p className="mt-2 text-sm text-ink-soft">Please wait while we check your secure verification link.</p>}
          {result === "success" && <p role="status" className="mt-2 text-sm text-ink-soft">{message}</p>}
          {result === "already" && <p role="status" className="mt-2 text-sm text-ink-soft">This email address is already verified. You can sign in.</p>}
          {result === "expired" && <p className="mt-2 text-sm text-ink-soft">Verification links expire after 24 hours. Request a fresh link below.</p>}
          {result === "invalid" && <p className="mt-2 text-sm text-ink-soft">The link may have already been replaced. Request a fresh link below.</p>}
          {result === "missing" && <p className="mt-2 text-sm text-ink-soft">Open the verification link from your email, or request another one below.</p>}
          {result === "error" && <p role="alert" className="mt-2 text-sm text-red-800">{message}</p>}
        </div>
        {!complete && result !== "loading" && <ResendVerificationForm />}
        <p className="mt-6 text-center text-sm"><Link to="/login" className="font-bold text-bridge hover:underline">Back to log in</Link></p>
      </div>
    </section>
  );
}

import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LoaderCircle } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { meRequest } from "@/services/authService";
import { roleHome } from "@/utils/profile";

export default function OAuthCallback() {
  const { replaceToken, setUser } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.hash.slice(1));
    const token = params.get("token");
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    if (!token) {
      setError("The sign-in link is missing. Please try again.");
      return;
    }

    const remember = sessionStorage.getItem("jobbridge_oauth_remember") !== "false";
    sessionStorage.removeItem("jobbridge_oauth_remember");
    replaceToken(token, remember);
    meRequest().then((user) => {
      setUser(user);
      navigate(roleHome(user.role), { replace: true });
    }).catch(() => {
      replaceToken(null);
      setError("We couldn't finish signing you in. Please try again.");
    });
  }, [navigate, replaceToken, setUser]);

  return (
    <section className="flex min-h-screen items-center justify-center bg-paper px-5">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-white p-7 text-center text-ink shadow-lg">
        {error ? (
          <>
            <h1 className="text-lg font-bold text-ink">Sign-in failed</h1>
            <p role="alert" className="mt-2 text-sm text-ink-soft">{error}</p>
            <Link to="/login" className="mt-5 inline-flex text-sm font-semibold text-bridge hover:text-bridge-dark hover:underline">Back to login</Link>
          </>
        ) : (
          <p className="flex items-center justify-center gap-2 text-sm font-medium text-ink"><LoaderCircle className="h-4 w-4 animate-spin text-bridge" aria-hidden="true" /> Finishing sign-in…</p>
        )}
      </div>
    </section>
  );
}

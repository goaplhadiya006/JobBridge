import { Loader2 } from "lucide-react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { allowedReturnPath, roleHome } from "@/utils/profile";

/** Pages for signed-out visitors only (login, register, password reset). A signed-in user is sent to their own home until they log out. */
export default function GuestRoute() {
  const { user, loading, guestRedirectDeferred } = useAuth();
  const from = (useLocation().state as { from?: string } | null)?.from;
  if (loading) {
    return <p className="flex items-center justify-center gap-2 py-24 text-sm"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading…</p>;
  }
  if (user && !guestRedirectDeferred) return <Navigate to={allowedReturnPath(from, user.role) ?? roleHome(user.role)} replace />;
  return <Outlet />;
}

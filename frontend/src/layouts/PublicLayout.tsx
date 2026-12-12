import { Outlet, useLocation } from "react-router-dom";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";

export default function PublicLayout() {
  const pathname = useLocation().pathname;
  const hideShell = pathname === "/oauth/callback" || pathname.startsWith("/recruiter");

  return (
    <div className="flex min-h-screen flex-col bg-slate-50/30">
      <a
        href="#client-main"
        className="sr-only z-50 rounded-md bg-white p-3 text-bridge focus:not-sr-only focus:fixed focus:left-3 focus:top-3 shadow-md"
      >
        Skip to page content
      </a>
      {!hideShell && <SiteHeader />}
      <main id="client-main" tabIndex={-1} className="client-canvas min-w-0 flex-1">
        <Outlet />
      </main>
      {!hideShell && (
        <SiteFooter
          compact={
            pathname === "/login" ||
            pathname === "/register" ||
            pathname === "/forgot-password" ||
            pathname.startsWith("/reset-password/")
          }
        />
      )}
    </div>
  );
}

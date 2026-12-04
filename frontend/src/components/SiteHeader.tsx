import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  ChevronRight,
  GraduationCap,
  Info,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  X,
} from "lucide-react";
import LogoMark from "@/components/LogoMark";
import NotificationBell from "@/components/NotificationBell";
import ThemeToggle from "@/components/ThemeToggle";
import { useAuth } from "@/contexts/AuthContext";
import { roleHome } from "@/utils/profile";

const navLinks = [
  { to: "/jobs", label: "Jobs", icon: Briefcase },
  { to: "/internships", label: "Internships", icon: GraduationCap },
  { to: "/companies", label: "Companies", icon: Building2 },
  { to: "/about", label: "About", icon: Info },
  { to: "/contact", label: "Contact", icon: Mail },
];

export default function SiteHeader() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const pathname = location.pathname;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  // Track scroll position for dynamic glassmorphism effect
  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 12);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close mobile drawer on Escape key or outside click
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [mobileMenuOpen]);

  const handleLogout = async () => {
    await logout();
    window.location.replace("/");
  };

  return (
    <header
      ref={headerRef}
      className={`site-header sticky top-0 z-50 w-full transition-all duration-300 ${
        scrolled
          ? "bg-white/95 backdrop-blur-md shadow-[0_4px_20px_-4px_rgba(15,23,42,0.06)] border-b border-slate-200/80 py-3"
          : "bg-white/85 backdrop-blur-md border-b border-slate-200/50 py-3.5"
      }`}
    >
      <div className="site-header__inner mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Brand / Logo (Keeping exact name & logo) */}
        <Link
          to="/"
          className="site-header__brand group flex items-center gap-2.5 rounded-xl py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-bridge select-none"
          aria-label="JobBridge Home"
        >
          <div className="relative flex items-center justify-center transition-transform duration-300 ease-out group-hover:scale-105">
            <LogoMark className="h-8 w-8 drop-shadow-sm" />
          </div>
          <span className="text-xl font-extrabold tracking-tight text-slate-900 group-hover:text-slate-800 transition-colors">
            Job<span className="text-bridge font-black">Bridge</span>
          </span>
        </Link>

        {/* Desktop Navigation Pill Bar */}
        <nav
          aria-label="Main Navigation"
          className="site-header__nav hidden lg:flex items-center gap-1 p-1 rounded-full bg-slate-100/80 border border-slate-200/70 shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)] backdrop-blur-sm"
        >
          {navLinks.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) =>
                `relative px-4 py-1.5 rounded-full text-[13.5px] font-medium transition-all duration-200 select-none ${
                  isActive
                    ? "bg-white text-bridge font-semibold shadow-[0_2px_6px_rgba(14,124,134,0.12)] border border-slate-200/60"
                    : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
                }`
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>

        {/* Desktop & Right Side Actions */}
        <div className="site-header__actions flex items-center gap-2 sm:gap-3">
          <ThemeToggle className="hidden sm:inline-flex" />
          {user ? (
            <>
              <NotificationBell />

              {/* User greeting pill */}
              <div className="hidden xl:flex items-center gap-2 pl-1 pr-3 py-1 rounded-full bg-slate-100/80 border border-slate-200/60 text-xs text-slate-700">
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-bridge text-white font-bold text-[11px] uppercase shadow-xs">
                  {user.name ? user.name.charAt(0) : "U"}
                </div>
                <span className="max-w-[110px] truncate font-medium text-slate-800">
                  {user.name?.split(" ")[0] || "Account"}
                </span>
              </div>

              {/* Dashboard / Admin Return */}
              <Link
                to={roleHome(user.role)}
                className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100/90 hover:bg-bridge-tint/60 hover:text-bridge border border-slate-200/70 rounded-full transition-all duration-200 shadow-2xs hover:shadow-xs"
                aria-label={user.role === "admin" ? "Return to Admin" : "Dashboard"}
              >
                {user.role === "admin" ? (
                  <>
                    <ArrowLeft className="h-4 w-4 text-bridge" aria-hidden />
                    <span className="hidden sm:inline">Return to Admin</span>
                    <span className="sm:hidden">Admin</span>
                  </>
                ) : (
                  <>
                    <LayoutDashboard className="h-4 w-4 text-bridge" aria-hidden />
                    <span className="hidden sm:inline">Dashboard</span>
                  </>
                )}
              </Link>

              {/* Log out */}
              <button
                type="button"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50/80 rounded-full transition-all duration-200 border border-transparent hover:border-rose-100"
                aria-label="Log out"
                onClick={handleLogout}
              >
                <LogOut className="h-4 w-4" aria-hidden />
                <span className="hidden sm:inline">Log out</span>
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="inline-flex items-center justify-center px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:text-bridge hover:bg-slate-100/80 rounded-full transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-bridge"
              >
                Log in
              </Link>
              <Link
                to="/register"
                aria-current={pathname === "/register" ? "page" : undefined}
                className="group relative inline-flex items-center justify-center gap-1.5 px-4 sm:px-5 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-bridge via-[#0e7c86] to-bridge-dark hover:from-[#0f8c97] hover:to-[#084e55] rounded-full shadow-[0_2px_8px_rgba(14,124,134,0.22)] hover:shadow-[0_4px_14px_rgba(14,124,134,0.32)] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-bridge focus-visible:ring-offset-2"
              >
                <span>Sign up</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            </>
          )}

          {/* Mobile Menu Hamburger Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="lg:hidden flex items-center justify-center h-9 w-9 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/80 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-bridge ml-1"
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Hairline gradient accent on bottom border */}
      <div className="absolute bottom-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-bridge/25 to-transparent pointer-events-none" />

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-slate-200/80 bg-white/98 backdrop-blur-xl px-4 pt-3 pb-6 shadow-xl transition-all animate-in fade-in slide-in-from-top-2 duration-200">
          <nav aria-label="Mobile Navigation" className="flex flex-col gap-1.5">
            {navLinks.map((link) => {
              const Icon = link.icon;
              return (
                <NavLink
                  key={link.to}
                  to={link.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                      isActive
                        ? "bg-bridge/10 text-bridge shadow-2xs font-bold"
                        : "text-slate-700 hover:bg-slate-100/80 hover:text-slate-900"
                    }`
                  }
                >
                  <span className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-bridge">
                      <Icon className="h-4 w-4" />
                    </div>
                    {link.label}
                  </span>
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                </NavLink>
              );
            })}
          </nav>

          <div className="mt-3 flex items-center justify-between rounded-xl border border-slate-200/70 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <span>Appearance</span><ThemeToggle />
          </div>

          {/* Mobile Auth Actions */}
          <div className="mt-4 pt-4 border-t border-slate-200/70 flex flex-col gap-2">
            {user ? (
              <>
                <div className="flex items-center gap-3 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/60 mb-1">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-bridge text-white font-bold text-sm uppercase shadow-2xs">
                    {user.name ? user.name.charAt(0) : "U"}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 truncate">{user.name}</p>
                    <p className="text-xs text-slate-500 capitalize">{user.role.replace("_", " ")}</p>
                  </div>
                </div>

                <Link
                  to={roleHome(user.role)}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-bridge-dark bg-bridge-tint hover:bg-bridge-tint/80 transition-colors"
                >
                  <LayoutDashboard className="h-4 w-4" />
                  <span>Go to Dashboard</span>
                </Link>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100/70 transition-colors"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Log out</span>
                </button>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-center py-2.5 px-4 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
                >
                  Log in
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-bridge hover:bg-bridge-dark shadow-sm transition-colors"
                >
                  <span>Sign up</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}


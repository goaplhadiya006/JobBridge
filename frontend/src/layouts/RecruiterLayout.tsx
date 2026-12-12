import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { Briefcase, Building2, CalendarDays, ExternalLink, LayoutDashboard, ListChecks, LogOut } from "lucide-react";
import ClientPageFrame from "@/components/ClientPageFrame";
import LogoMark from "@/components/LogoMark";
import { useAuth } from "@/contexts/AuthContext";
import ThemeToggle from "@/components/ThemeToggle";

const nav = [
  { to: "/recruiter/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/recruiter/profile", label: "Company", icon: Building2 },
  { to: "/recruiter/jobs", label: "My jobs", icon: Briefcase },
  { to: "/recruiter/applications", label: "Applications", icon: ListChecks },
  { to: "/recruiter/interviews", label: "Interviews", icon: CalendarDays },
];

export default function RecruiterLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="recruiter-site-shell flex min-h-screen flex-col">
      <header className="workspace-header workspace-header--recruiter">
        <div className="workspace-header__inner">
          <Link to="/recruiter/dashboard" className="workspace-header__brand">
            <LogoMark className="h-7 w-7" /> <span>Job<span className="text-bridge">Bridge</span></span>
            <span className="workspace-header__badge">Recruiter</span>
          </Link>
          <div className="workspace-header__actions">
            <ThemeToggle />
            <span className="workspace-header__user">{user?.name}</span>
            <Link to="/" aria-label="View public site" className="btn-ghost workspace-header__site"><ExternalLink className="h-4 w-4" aria-hidden /> <span>View site</span></Link>
            <button aria-label="Log out" className="btn-primary workspace-header__logout" onClick={async () => { await logout(); navigate("/login", { replace: true }); }}>
              <LogOut className="h-4 w-4" aria-hidden /> <span>Log out</span>
            </button>
          </div>
        </div>
      </header>
      <ClientPageFrame className="!my-0 flex-1 px-3 py-4 sm:px-5 sm:py-7 lg:px-6">
        <div className="mx-auto grid w-full max-w-7xl gap-5 sm:gap-7 lg:grid-cols-[220px_minmax(0,1fr)]">
          <nav aria-label="Recruiter" className="client-nav flex min-w-0 snap-x snap-mandatory gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
            {nav.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className={({ isActive }) => `flex min-h-10 shrink-0 snap-start items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition duration-150 hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bridge ${isActive ? "bg-bridge-tint text-bridge-dark" : "text-ink-soft hover:bg-white hover:text-ink"}`}>
                <Icon className="h-4 w-4" aria-hidden /> {label}
              </NavLink>
            ))}
          </nav>
          <section className="min-w-0 rounded-2xl border border-line/80 bg-white p-4 shadow-sm sm:p-6 lg:p-8"><Outlet /></section>
        </div>
      </ClientPageFrame>
    </div>
  );
}

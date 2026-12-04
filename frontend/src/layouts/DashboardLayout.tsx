import { useEffect, useRef } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { Award, Bell, BellRing, Bookmark, BriefcaseBusiness, FileText, LayoutDashboard, ListChecks, Map, MessageSquareText, Settings, Sparkles, Target, UserRound, WandSparkles } from "lucide-react";
import ClientPageFrame from "@/components/ClientPageFrame";
import ThemeToggle from "@/components/ThemeToggle";

const nav = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/dashboard/profile", label: "Profile", icon: UserRound },
  { to: "/jobs", label: "Find jobs", icon: BriefcaseBusiness, end: true },
  { to: "/dashboard/resume", label: "Resume", icon: FileText },
  { to: "/dashboard/resume-builder", label: "Resume builder", icon: WandSparkles },
  { to: "/dashboard/portfolio", label: "Portfolio", icon: Award },
  { to: "/dashboard/applications", label: "Applications", icon: ListChecks },
  { to: "/dashboard/notifications", label: "Notifications", icon: Bell },
  { to: "/dashboard/saved-jobs", label: "Saved jobs", icon: Bookmark },
  { to: "/dashboard/job-alerts", label: "Job alerts", icon: BellRing },
  { to: "/dashboard/recommendations", label: "Recommendations", icon: Sparkles },
  { to: "/dashboard/skill-gap", label: "Skill gap", icon: Target },
  { to: "/dashboard/career-roadmap", label: "Career roadmap", icon: Map },
  { to: "/dashboard/mock-interview", label: "Mock interview", icon: MessageSquareText },
  { to: "/dashboard/settings", label: "Settings", icon: Settings },
];

export default function DashboardLayout() {
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = navRef.current;
    if (!element) return;
    const scrollWithWheel = (event: WheelEvent) => {
      if (window.matchMedia("(max-width: 767px)").matches || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const maxScroll = element.scrollHeight - element.clientHeight;
      if (maxScroll <= 0) return;
      const canScrollUp = element.scrollTop > 0;
      const canScrollDown = element.scrollTop < maxScroll;
      if ((event.deltaY < 0 && canScrollUp) || (event.deltaY > 0 && canScrollDown)) {
        const multiplier = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? element.clientHeight : 1;
        event.preventDefault();
        element.scrollTop += event.deltaY * multiplier;
      }
    };
    element.addEventListener("wheel", scrollWithWheel, { passive: false });
    return () => element.removeEventListener("wheel", scrollWithWheel);
  }, []);

  return (
    <ClientPageFrame className="!my-0 client-dashboard-frame">
    <div className="candidate-dashboard relative isolate mx-auto w-full max-w-6xl">
      <div className="candidate-dashboard__aura" aria-hidden="true"><span /><span /><span /></div>
      <header className="candidate-dashboard__hero relative z-10 mb-5 flex items-center justify-between gap-4 overflow-hidden rounded-2xl px-5 py-4 sm:mb-6 sm:px-6 sm:py-5">
        <div className="relative z-10 min-w-0">
          <p className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.2em] text-bridge-dark"><Sparkles className="h-3.5 w-3.5" aria-hidden /> Candidate space</p>
          <p className="mt-1 text-sm text-ink-soft">Your career tools, all in one place.</p>
        </div>
        <ThemeToggle className="relative z-10" />
        <div className="candidate-dashboard__orbit" aria-hidden="true"><span /><span /><i /></div>
      </header>
      <div className="relative z-10 grid w-full gap-5 sm:gap-6 md:grid-cols-[200px_minmax(0,1fr)]">
        <nav ref={navRef} tabIndex={0} aria-label="Dashboard" className="client-nav flex min-w-0 snap-x snap-mandatory gap-1 overflow-x-auto pb-2 md:flex-col md:overflow-visible md:rounded-2xl md:p-2 md:pb-2">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => `client-nav-link flex min-h-10 shrink-0 snap-start items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition duration-150 hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bridge ${isActive ? "bg-bridge-tint text-bridge-dark" : "text-ink-soft hover:bg-white hover:text-ink"}`}>
              <span className="client-nav-icon"><Icon className="h-4 w-4" aria-hidden /></span><span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <section className="candidate-dashboard__content min-w-0"><Outlet /></section>
      </div>
    </div>
    </ClientPageFrame>
  );
}

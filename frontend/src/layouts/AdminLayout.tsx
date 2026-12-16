import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import LogoMark from "@/components/LogoMark";
import { Activity, BarChart3, Briefcase, Building2, ChevronLeft, ExternalLink, GraduationCap, LayoutDashboard, ListChecks, LogOut, Mail, Menu, Search, Settings, ShieldAlert, Tags, Users, X, Bell } from "lucide-react";
import { useResource } from "@/hooks/useResource";
import { overviewRequest } from "@/services/adminService";
import ThemeToggle from "@/components/ThemeToggle";

const groups = [
  { label: "Overview", items: [
    { to: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/admin/analytics", label: "Analytics", icon: BarChart3 },
  ] },
  { label: "Management", items: [
    { to: "/admin/users", label: "Users", icon: Users },
    { to: "/admin/companies", label: "Companies", icon: Building2 },
    { to: "/admin/jobs", label: "Jobs", icon: Briefcase },
    { to: "/admin/internships", label: "Internships", icon: GraduationCap },
    { to: "/admin/applications", label: "Applications", icon: ListChecks },
    { to: "/admin/skills", label: "Skills", icon: Tags },
  ] },
  { label: "Moderation", items: [
    { to: "/admin/moderation", label: "Trust & safety", icon: ShieldAlert },
    { to: "/admin/messages", label: "Messages", icon: Mail },
  ] },
  { label: "System", items: [
    { to: "/admin/activity", label: "Activity logs", icon: Activity },
    { to: "/admin/settings", label: "Settings", icon: Settings },
  ] },
];
const nav = groups.flatMap((group) => group.items);

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [quickFind, setQuickFind] = useState("");
  const [quickFindMessage, setQuickFindMessage] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileToggleRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const overview = useResource(overviewRequest, []);
  const currentPage = nav.find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`))?.label ?? "Admin";

  useEffect(() => { setMobileOpen(false); }, [pathname]);
  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    const previousRootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    const focusable = () => [...(sidebarRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? [])]
      .filter((element) => element.getClientRects().length > 0);
    focusable()[0]?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) return;
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items[items.length - 1].focus(); }
      else if (!event.shiftKey && document.activeElement === items[items.length - 1]) { event.preventDefault(); items[0].focus(); }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("keydown", closeOnEscape);
      document.body.style.overflow = previousOverflow;
      document.documentElement.style.overflow = previousRootOverflow;
      mobileToggleRef.current?.focus();
    };
  }, [mobileOpen]);

  function goToAdminPage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = quickFind.trim().toLowerCase();
    const page = nav.find((item) => item.label.toLowerCase().includes(query) || ((query === "reports" || query === "verification") && item.label === "Trust & safety"));
    if (!page) { setQuickFindMessage("No matching admin page. Try users, jobs, analytics, or messages."); return; }
    setQuickFindMessage(""); setQuickFind(""); setMobileOpen(false); navigate(page.to);
  }
  async function signOut() { await logout(); navigate("/login", { replace: true }); }

  return (
    <div className={`admin-shell${collapsed ? " admin-shell--collapsed" : ""}`}>
      <a href="#admin-main" className="sr-only z-50 rounded-md bg-white p-3 text-bridge focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to admin content</a>
      <header className="admin-topbar" aria-label="Admin workspace header">
        <div className="admin-topbar__brand">
          <button ref={mobileToggleRef} className="admin-icon-button admin-mobile-toggle" aria-label={mobileOpen ? "Close navigation" : "Open navigation"} aria-expanded={mobileOpen} aria-controls="admin-sidebar" onClick={() => setMobileOpen(!mobileOpen)}>{mobileOpen ? <X /> : <Menu />}</button>
          <Link to="/admin/dashboard" className="admin-brand"><LogoMark className="h-8 w-8" /><span>Job<span>Bridge</span></span><b>ADMIN</b></Link>
        </div>
        <div className="admin-topbar__context"><span>Workspace</span><i>/</i><strong>{currentPage}</strong></div>
        <form className="admin-quick-find" role="search" aria-label="Find an admin page" onSubmit={goToAdminPage}>
          <Search className="admin-quick-find__icon" aria-hidden="true" />
          <input aria-label="Find an admin page" list="admin-page-options" value={quickFind} onChange={(event) => { setQuickFind(event.target.value); setQuickFindMessage(""); }} placeholder="Search pages…" />
          <datalist id="admin-page-options">{nav.map((item) => <option key={item.to} value={item.label} />)}</datalist>
          <kbd>↵</kbd><span className="sr-only" role="status" aria-live="polite">{quickFindMessage}</span>
        </form>
        <div className="admin-topbar__actions">
          <Link to="/admin/messages" className="admin-icon-button admin-notifications" aria-label={`Messages${overview.data?.newMessages ? `, ${overview.data.newMessages} unread` : ""}`} title="Messages">
            <Bell aria-hidden="true" />{Boolean(overview.data?.newMessages) && <span>{overview.data?.newMessages}</span>}
          </Link>
          <div className="admin-profile"><span className="admin-profile__avatar" aria-hidden="true">{(user?.name || "A").trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span><span className="admin-profile__name">{user?.name || "Administrator"}<small>Administrator</small></span></div>
          <ThemeToggle />
          <Link to="/" className="admin-icon-button admin-public-link" aria-label="View public site" title="View public site"><ExternalLink aria-hidden="true" /></Link>
          <button className="admin-icon-button admin-signout" onClick={signOut} aria-label="Log out" title="Log out"><LogOut aria-hidden="true" /></button>
        </div>
      </header>
      <div className="admin-body">
        {mobileOpen && <button className="admin-sidebar-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
        <aside ref={sidebarRef} id="admin-sidebar" className={`admin-sidebar${mobileOpen ? " admin-sidebar--open" : ""}`} aria-label="Admin navigation">
          <button className="admin-collapse-button" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}><ChevronLeft aria-hidden="true" /></button>
          <nav aria-label="Admin sections">
            {groups.map((group) => <div className="admin-nav-group" key={group.label}>
              <p className="admin-nav-group__label">{group.label}</p>
              {group.items.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} title={collapsed ? label : undefined} onClick={() => setMobileOpen(false)} className={({ isActive }) => `admin-nav-link${isActive ? " is-active" : ""}`}>
                <Icon aria-hidden="true" /><span>{label}</span>{label === "Messages" && Boolean(overview.data?.newMessages) && <i>{overview.data?.newMessages}</i>}
              </NavLink>)}
            </div>)}
          </nav>
          <div className="admin-sidebar__bottom"><div className="admin-sidebar__admin"><span className="admin-profile__avatar" aria-hidden="true">{(user?.name || "A").trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span><span className="admin-profile__name">{user?.name || "Administrator"}<small>Workspace admin</small></span></div><button onClick={signOut} aria-label="Log out" title="Log out"><LogOut aria-hidden="true" /></button></div>
        </aside>
        <main id="admin-main" tabIndex={-1} className="admin-workspace"><div className="admin-workspace__inner"><Outlet context={{ overview }} /></div><footer className="admin-workspace__footer"><span>JobBridge Admin</span><span>Operations workspace</span></footer></main>
      </div>
    </div>
  );
}

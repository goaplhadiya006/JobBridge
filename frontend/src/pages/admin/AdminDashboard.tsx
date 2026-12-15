import { useState } from "react";
import type { ReactNode } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Activity, ArrowRight, BarChart3, Briefcase, Building2, CircleAlert, FileText, ListChecks, Mail, ShieldCheck, Users } from "lucide-react";
import { ChartCard, BarList, LineChart, ShareBar } from "@/components/charts";
import { AdminPageFrame, SelectFilter } from "@/components/AdminBits";
import { CardSkeletons } from "@/components/JobCard";
import { ErrorState } from "@/components/StateMessage";
import { useResource } from "@/hooks/useResource";
import { analyticsRequest } from "@/services/adminService";
import { timeAgo } from "@/utils/format";
import { useAuth } from "@/contexts/AuthContext";
import type { AdminOverview } from "@/types";

type OverviewState = { data: AdminOverview | null; state: "loading" | "ready" | "error"; error: string; reload: () => Promise<void> };
type AdminOutlet = { overview: OverviewState };
const pct = (n: number | null) => n === null ? "—" : `${n}%`;

function MetricTile({ label, value, hint, icon, to, tone = "teal" }: { label: string; value: number | string; hint: string; icon: ReactNode; to: string; tone?: "teal" | "amber" | "red" }) {
  return <Link to={to} className={`admin-kpi admin-kpi--${tone}`}>
    <span className="admin-kpi__icon">{icon}</span><span className="admin-kpi__label">{label}</span>
    <strong>{value}</strong><span className="admin-kpi__hint">{hint}</span><ArrowRight className="admin-kpi__arrow" aria-hidden="true" />
  </Link>;
}

export default function AdminDashboard() {
  const { overview } = useOutletContext<AdminOutlet>();
  const { user } = useAuth();
  const [days, setDays] = useState("30");
  const analytics = useResource(() => analyticsRequest(Number(days)), [days]);
  const date = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  const hour = new Date().getHours();
  const salutation = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  if (overview.state === "loading" || !overview.data) return <AdminPageFrame pageName="dashboard"><CardSkeletons count={3} /></AdminPageFrame>;
  if (overview.state === "error") return <AdminPageFrame pageName="dashboard"><ErrorState message={overview.error} onRetry={overview.reload} /></AdminPageFrame>;
  const { totals: t, newMessages, recentActivity, attention } = overview.data;
  const a = analytics.data;
  const openCount = attention.pendingVerifications + attention.unresolvedReports;
  const reviewHref = attention.pendingVerifications ? "/admin/moderation?tab=verifications" : attention.unresolvedReports ? "/admin/moderation?tab=reports" : "/admin/moderation";

  return <AdminPageFrame pageName="dashboard">
    <div className="admin-dashboard">
      <header className="admin-overview-header">
        <div className="admin-overview-copy"><p className="admin-overview-eyebrow">JOBBRIDGE · ADMIN OVERVIEW</p><p className="admin-overview-date">{date}</p><h1>{salutation}, {user?.name?.trim().split(/\s+/)[0] || "Admin"}</h1><p className="admin-overview-subtitle">Here’s what’s happening across JobBridge today.</p></div>
        <div className="admin-overview-opportunities" aria-label={`${t.openListings} open opportunities`}><span className="admin-overview-opportunities__icon"><Briefcase aria-hidden="true" /></span><small>Open opportunities</small><strong>{t.openListings}</strong><span className="admin-overview-opportunities__caption">Published jobs and internships</span></div>
        <div className="admin-overview-actions"><Link to={reviewHref} className="admin-button admin-button--primary"><ShieldCheck aria-hidden="true" /> Review queue{openCount > 0 && <b>{openCount}</b>}</Link><Link to="/admin/analytics" className="admin-button"><BarChart3 aria-hidden="true" /> View analytics</Link></div>
      </header>

      <section aria-labelledby="overview-kpis">
        <div className="admin-section-heading"><div><h2 id="overview-kpis">Platform overview</h2><p>Live totals from the JobBridge database</p></div><span className="admin-live-status"><i /> Live data</span></div>
        <div className="admin-kpi-grid">
          <MetricTile label="Total users" value={t.users} hint={`${t.jobSeekers} job seekers | ${t.recruiters} recruiters | ${t.admins} admins`} icon={<Users />} to="/admin/users" />
          <MetricTile label="Companies" value={t.companies} hint={`${t.verifiedCompanies} verified`} icon={<Building2 />} to="/admin/companies" />
          <MetricTile label="Live listings" value={t.openListings} hint="Published and unblocked" icon={<Briefcase />} to="/admin/jobs" />
          <MetricTile label="Applications" value={t.applications} hint={`${pct(t.averageMatchScore)} average match`} icon={<ListChecks />} to="/admin/applications" />
          <MetricTile label="Company reviews" value={attention.pendingVerifications} hint="Awaiting verification" icon={<Building2 />} tone="amber" to="/admin/moderation?tab=verifications" />
          <MetricTile label="Open reports" value={attention.unresolvedReports} hint="Requires moderation" icon={<CircleAlert />} tone={attention.unresolvedReports ? "red" : "teal"} to="/admin/moderation?tab=reports" />
        </div>
        <div className="admin-kpi-footnote"><span><span className="admin-kpi-footnote__dot" />{t.blockedUsers} blocked accounts</span><span>{t.resumeAnalyses} analysed resumes · {t.averageResumeScore === null ? "No average resume score yet" : `Average resume score ${t.averageResumeScore}/100`}</span></div>
      </section>

      <div className="admin-dashboard-grid">
        <section className="admin-panel admin-dashboard-trends">
          <div className="admin-panel-heading"><div><h2>Platform activity</h2><p>Daily new accounts, listings and applications</p></div><SelectFilter label="Activity range" value={days} onChange={setDays} options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }]} /></div>
          {analytics.state === "loading" && <CardSkeletons count={1} />}
          {analytics.state === "error" && <ErrorState message={analytics.error} onRetry={analytics.reload} />}
          {a && <ChartCard title={`${a.trends.days}-day activity`} subtitle="Daily totals · UTC"><LineChart series={[{ name: "Users", points: a.trends.users }, { name: "Jobs + internships", points: a.trends.jobs }, { name: "Applications", points: a.trends.applications }]} /></ChartCard>}
        </section>
        <section className="admin-panel admin-dashboard-queue">
          <div className="admin-panel-heading"><div><h2>Needs attention</h2><p>Items waiting for an admin</p></div><span className="admin-panel-heading__icon"><ShieldCheck /></span></div>
          <ul className="admin-attention-list">
            <li><Link to="/admin/moderation?tab=verifications"><span className="admin-attention-icon admin-attention-icon--amber"><Building2 /></span><span className="admin-attention-copy"><strong>Company verifications</strong><small>Review submitted company details</small></span><b>{attention.pendingVerifications}</b><ArrowRight /></Link></li>
            <li><Link to="/admin/moderation?tab=reports"><span className="admin-attention-icon admin-attention-icon--red"><ShieldCheck /></span><span className="admin-attention-copy"><strong>Unresolved reports</strong><small>Review flags from the community</small></span><b>{attention.unresolvedReports}</b><ArrowRight /></Link></li>
            <li><Link to="/admin/messages"><span className="admin-attention-icon"><Mail /></span><span className="admin-attention-copy"><strong>New messages</strong><small>Contact requests to respond to</small></span><b>{newMessages}</b><ArrowRight /></Link></li>
            <li><Link to="/admin/users?blocked=true"><span className="admin-attention-icon"><Users /></span><span className="admin-attention-copy"><strong>Blocked users</strong><small>View restricted accounts</small></span><b>{t.blockedUsers}</b><ArrowRight /></Link></li>
          </ul>
        </section>
        {a && <section className="admin-panel admin-dashboard-insights"><div className="admin-panel-heading"><div><h2>Hiring insights</h2><p>Application outcomes and in-demand roles</p></div></div><div className="admin-insights-grid"><ChartCard title="Application status"><ShareBar items={a.distributions.applicationStatuses} /></ChartCard><ChartCard title="Live jobs by category"><BarList items={a.distributions.jobCategories} /></ChartCard></div></section>}
        <section className="admin-panel admin-dashboard-activity">
          <div className="admin-panel-heading"><div><h2>Recent activity</h2><p>Latest platform and admin events</p></div><Link to="/admin/activity" className="admin-panel-viewall">View all <ArrowRight /></Link></div>
          {recentActivity.length === 0 ? <p className="admin-empty-note">No recent activity to show.</p> : <ol className="admin-activity-timeline">{recentActivity.slice(0, 7).map((event) => <li key={event._id}><span className="admin-activity-timeline__icon"><Activity /></span><span className="admin-activity-timeline__body"><strong title={event.summary}>{event.summary}</strong><small>{event.actorName ? `${event.actorName}${event.actorRole ? ` · ${event.actorRole.replace("_", " ")}` : ""} · ` : ""}{timeAgo(event.createdAt)}</small></span></li>)}</ol>}
        </section>
      </div>
      <p className="admin-dashboard-disclaimer"><FileText aria-hidden="true" /> Match and resume scores reflect stored model results; they are informational signals and not hiring decisions.</p>
    </div>
  </AdminPageFrame>;
}

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Bell, Bookmark, BriefcaseBusiness, CalendarDays, CheckCircle2, Circle, Clock3, FileText, Search, Sparkles, UserRound } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { myApplicationSummaryRequest, myInterviewsRequest, notificationsRequest, savedJobsRequest, type InterviewSchedule, type MyApplicationSummary } from "@/services/applicationService";
import { recommendationsRequest, type RecommendationOutcome } from "@/services/recommendationService";
import type { AppNotification, Job } from "@/types";
import { profileCompleteness } from "@/utils/profile";
import { timeAgo, typeLabel } from "@/utils/format";

type DashboardData = {
  applications: MyApplicationSummary | null;
  interviews: InterviewSchedule[];
  savedJobs: Job[];
  notifications: AppNotification[];
  recommendations: RecommendationOutcome | null;
  failures: string[];
};
const emptyData: DashboardData = { applications: null, interviews: [], savedJobs: [], notifications: [], recommendations: null, failures: [] };

const CareerAssistant = lazy(() => import("@/components/CareerAssistant"));
const CareerGuidanceForm = lazy(() => import("@/components/CareerAssistant").then((module) => ({ default: module.CareerGuidanceForm })));

const statusRows = [
  { key: "applied", label: "Applied", color: "#0e7c86" },
  { key: "reviewing", label: "Under review", color: "#527db4" },
  { key: "shortlisted", label: "Shortlisted", color: "#13a38e" },
  { key: "interview", label: "Interview", color: "#c78b14" },
  { key: "selected", label: "Selected", color: "#448b55" },
  { key: "rejected", label: "Rejected", color: "#c4565d" },
  { key: "withdrawn", label: "Withdrawn", color: "#8b969f" },
] as const;

function upcomingInterviewCount(interviews: InterviewSchedule[]) {
  const now = Date.now();
  return interviews.filter((interview) => {
    if (!["proposed", "confirmed"].includes(interview.status)) return false;
    const dates = interview.status === "confirmed" && interview.selectedSlot
      ? [interview.selectedSlot]
      : interview.slots.map((slot) => slot.startAt);
    return dates.some((date) => new Date(date).getTime() >= now);
  }).length;
}

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export default function DashboardHome() {
  const { user } = useAuth();
  const [data, setData] = useState(emptyData);
  const [loading, setLoading] = useState(true);
  const [careerToolsReady, setCareerToolsReady] = useState(false);
  const careerToolsRef = useRef<HTMLDivElement>(null);
  const { checks, percent } = useMemo(() => user ? profileCompleteness(user) : { checks: [], percent: 0 }, [user]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const coreRequests = Promise.allSettled([
      myApplicationSummaryRequest(), myInterviewsRequest(), savedJobsRequest(), notificationsRequest(1),
    ]);
    void coreRequests.then((results) => {
      if (!active) return;
      const failures: string[] = [];
      const value = <T,>(index: number, label: string, fallback: T): T => {
        const result = results[index];
        if (result.status === "fulfilled") return result.value as T;
        failures.push(label);
        return fallback;
      };
      if (results[3].status === "fulfilled") {
        window.dispatchEvent(new CustomEvent<number>("notifications:count", { detail: results[3].value.unreadCount }));
      }
      setData((current) => ({
        ...current,
        applications: value(0, "applications", null),
        interviews: value(1, "interviews", []),
        savedJobs: value(2, "saved jobs", []),
        notifications: results[3].status === "fulfilled" ? results[3].value.notifications : (failures.push("notifications"), []),
        failures: [...new Set([...failures, ...current.failures.filter((failure) => failure === "recommendations")])],
      }));
      setLoading(false);
    });
    void recommendationsRequest({ limit: 3 }).then((recommendations) => {
      if (!active) return;
      setData((current) => ({
        ...current,
        recommendations,
        failures: current.failures.filter((failure) => failure !== "recommendations"),
      }));
    }).catch(() => {
      if (!active) return;
      setData((current) => ({
        ...current,
        failures: [...new Set([...current.failures, "recommendations"])],
      }));
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const target = careerToolsRef.current;
    if (!target || !("IntersectionObserver" in window)) {
      setCareerToolsReady(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setCareerToolsReady(true);
        observer.disconnect();
      }
    }, { rootMargin: "300px 0px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  if (!user) return null;
  const total = data.applications?.total ?? 0;
  const interviews = upcomingInterviewCount(data.interviews);
  const unread = data.notifications.filter((notification) => !notification.isRead).length;
  const recommendations = data.recommendations?.kind === "ok" ? data.recommendations.data.recommendations : [];
  const maxStatus = Math.max(1, ...statusRows.map((row) => data.applications?.statuses[row.key] ?? 0));
  const activity = [
    ...(data.applications?.recentApplications ?? []).map((application) => ({
      key: application._id, title: `Applied for ${application.job.title}`, detail: application.job.company.name,
      date: application.createdAt, icon: BriefcaseBusiness, to: "/dashboard/applications" as const,
    })),
    ...data.notifications.slice(0, 3).map((notification) => ({
      key: notification._id, title: notification.title, detail: notification.message,
      date: notification.createdAt, icon: Bell, to: notification.link || "/dashboard/notifications",
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 5);

  return (
    <div className="candidate-overview">
      <header className="overview-welcome">
        <div className="overview-welcome__copy">
          <p className="overview-eyebrow"><Sparkles size={14} aria-hidden /> Candidate dashboard</p>
          <h1>{greeting()}, {user.name.split(" ")[0]}.</h1>
          <p>Keep your search moving. Here’s a clear view of your applications and next steps.</p>
          <div className="overview-welcome__actions">
            <Link className="overview-primary-action" to="/jobs"><Search size={16} aria-hidden /> Find jobs <ArrowRight size={15} aria-hidden /></Link>
            <Link className="overview-secondary-action" to="/dashboard/resume"><FileText size={16} aria-hidden /> Improve your resume</Link>
          </div>
        </div>
        <div className="overview-welcome__profile">
          <div className="overview-avatar"><UserRound size={19} aria-hidden /></div>
          <span>Profile strength</span>
          <strong>{percent}%</strong>
          <div className="overview-profile-meter" role="progressbar" aria-label="Profile completeness" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${percent}%` }} /></div>
          <Link to="/dashboard/profile">Complete your profile <ArrowRight size={13} aria-hidden /></Link>
        </div>
        <div className="overview-orbit" aria-hidden="true"><span /><span /><i /></div>
      </header>

      <section className="overview-stats" aria-label="Your job search at a glance">
        {[
          { label: "Applications", value: data.applications?.total, note: "Across all roles", icon: BriefcaseBusiness, to: "/dashboard/applications", tone: "teal" },
          { label: "Under review", value: data.applications?.statuses.reviewing, note: "Being considered", icon: Clock3, to: "/dashboard/applications?status=reviewing", tone: "blue" },
          { label: "Shortlisted", value: data.applications?.statuses.shortlisted, note: "You’re progressing", icon: CheckCircle2, to: "/dashboard/applications?status=shortlisted", tone: "green" },
          { label: "Upcoming interviews", value: data.failures.includes("interviews") ? undefined : interviews, note: "Scheduled or proposed", icon: CalendarDays, to: "/dashboard/applications", tone: "amber" },
          { label: "Saved jobs", value: data.failures.includes("saved jobs") ? undefined : data.savedJobs.length, note: "Roles to revisit", icon: Bookmark, to: "/dashboard/saved-jobs", tone: "violet" },
          { label: "Unread updates", value: data.failures.includes("notifications") ? undefined : unread, note: "Application activity", icon: Bell, to: "/dashboard/notifications", tone: "slate" },
        ].map(({ label, value, note, icon: Icon, to, tone }) => (
          <Link key={label} to={to} className={`overview-stat overview-stat--${tone}`}>
            <span className="overview-stat__icon"><Icon size={17} aria-hidden /></span>
            <span className="overview-stat__label">{label}</span>
            <strong>{loading && value === undefined ? "—" : value ?? "—"}</strong>
            <small>{note}</small>
          </Link>
        ))}
      </section>

      {data.failures.length > 0 && <p className="overview-data-note" role="status">Some dashboard data could not load. Refresh the page to try again.</p>}

      <div className="overview-main-grid">
        <section className="overview-panel overview-applications" aria-labelledby="application-summary-title">
          <div className="overview-panel__heading"><div><p className="overview-eyebrow">Stay on top of your search</p><h2 id="application-summary-title">Application progress</h2></div><Link to="/dashboard/applications">All applications <ArrowRight size={14} aria-hidden /></Link></div>
          {loading && !data.applications ? <div className="overview-loading" aria-label="Loading applications"><i /><i /><i /></div> : total === 0 ? <div className="overview-empty"><span><BriefcaseBusiness size={19} aria-hidden /></span><div><strong>Your next opportunity starts here</strong><p>Find a role that fits and keep every application organized here.</p><Link to="/jobs">Browse open jobs <ArrowRight size={14} aria-hidden /></Link></div></div> : <>
            <div className="overview-status-total"><strong>{total}</strong><span>applications across your search</span></div>
            <div className="overview-status-list">{statusRows.map((row) => {
              const count = data.applications?.statuses[row.key] ?? 0;
              return <Link key={row.key} to={`/dashboard/applications?status=${row.key}`} className="overview-status-row"><span className="overview-status-label"><i style={{ background: row.color }} />{row.label}</span><span className="overview-status-track"><i style={{ width: `${Math.max(count ? 5 : 0, (count / maxStatus) * 100)}%`, background: row.color }} /></span><strong>{count}</strong></Link>;
            })}</div>
          </>}
        </section>

        <section className="overview-panel overview-activity" aria-labelledby="recent-activity-title">
          <div className="overview-panel__heading"><div><p className="overview-eyebrow">Your latest updates</p><h2 id="recent-activity-title">Recent activity</h2></div><Link to="/dashboard/notifications">Notifications <ArrowRight size={14} aria-hidden /></Link></div>
          {loading && activity.length === 0 ? <div className="overview-loading" aria-label="Loading activity"><i /><i /><i /></div> : activity.length === 0 ? <div className="overview-activity-empty"><Circle size={18} aria-hidden /><span>New applications and updates will appear here.</span></div> : <ul className="overview-activity-list">{activity.map((item) => {
            const Icon = item.icon;
            return <li key={item.key}><span className="overview-activity-icon"><Icon size={15} aria-hidden /></span><Link to={item.to}><strong>{item.title}</strong><small>{item.detail}</small></Link><time dateTime={item.date}>{timeAgo(item.date)}</time></li>;
          })}</ul>}
          <div className="overview-unread"><Bell size={14} aria-hidden /><span>{unread ? `${unread} unread update${unread === 1 ? "" : "s"}` : "You’re up to date"}</span><Link to="/dashboard/notifications">View updates</Link></div>
        </section>
      </div>

      {recommendations.length > 0 && <section className="overview-panel overview-recommended" aria-labelledby="recommended-jobs-title">
        <div className="overview-panel__heading"><div><p className="overview-eyebrow">Matched to your profile</p><h2 id="recommended-jobs-title">Roles worth a look</h2></div><Link to="/dashboard/recommendations">See all matches <ArrowRight size={14} aria-hidden /></Link></div>
        <div className="overview-job-grid">{recommendations.slice(0, 3).map((item) => <article key={item.job._id} className="overview-job-card"><div className="overview-job-card__mark">{item.job.company.name.slice(0, 1).toUpperCase()}</div><div className="overview-job-card__body"><Link to={`/jobs/${item.job._id}`}><strong>{item.job.title}</strong></Link><span>{item.job.company.name} <i>·</i> {item.job.location}</span><small>{typeLabel(item.job.type)} <i>·</i> {item.job.isRemote ? "Remote" : item.job.workplaceType || "On-site"}</small></div><b>{item.matchScore}%<small> match</small></b></article>)}</div>
      </section>}

      <div ref={careerToolsRef} className="overview-lower-grid">
        {careerToolsReady ? <>
          <Suspense fallback={<div role="status" className="overview-panel min-h-96 animate-pulse" aria-label="Loading career assistant" />}>
            <CareerAssistant />
          </Suspense>
          <div className="overview-career-aside">
            <Suspense fallback={<div role="status" className="overview-panel min-h-80 animate-pulse" aria-label="Loading career guidance form" />}>
            <CareerGuidanceForm />
            </Suspense>
            <ProfileChecklist checks={checks} percent={percent} />
          </div>
        </> : <>
          <div className="overview-panel min-h-96" aria-hidden="true" />
          <div className="overview-career-aside">
            <div className="overview-panel min-h-80" aria-hidden="true" />
            <ProfileChecklist checks={checks} percent={percent} />
          </div>
        </>}
      </div>
    </div>
  );
}

function ProfileChecklist({ checks, percent }: { checks: ReturnType<typeof profileCompleteness>["checks"]; percent: number }) {
  return (
    <section className="overview-panel overview-profile-checklist" aria-labelledby="profile-checklist-title">
          <div className="overview-panel__heading"><div><p className="overview-eyebrow">A stronger profile gets noticed</p><h2 id="profile-checklist-title">Your next steps</h2></div><span>{percent}% complete</span></div>
          <div className="overview-checklist-meter" role="progressbar" aria-label="Profile completeness" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${percent}%` }} /></div>
          <ul>{checks.slice(0, 4).map((check) => <li key={check.label}>{check.done ? <CheckCircle2 size={16} aria-hidden /> : <Circle size={16} aria-hidden />}<span>{check.label}</span>{!check.done && <Link to="/dashboard/profile">Add <ArrowRight size={12} aria-hidden /></Link>}</li>)}</ul>
          <Link className="overview-panel-link" to="/dashboard/profile">Review your profile <ArrowRight size={14} aria-hidden /></Link>
    </section>
  );
}

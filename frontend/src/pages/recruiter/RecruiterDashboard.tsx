import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BriefcaseBusiness, Building2, CircleAlert, FileText, Sparkles } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { myCompanyRequest, myJobsRequest } from "@/services/jobService";
import { errorMessage } from "@/services/api";
import type { Company, Job } from "@/types";

export default function RecruiterDashboard() {
  const { user } = useAuth();
  const [company, setCompany] = useState<Company | null | undefined>(undefined);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const [companyResult, jobsResult] = await Promise.allSettled([myCompanyRequest(), myJobsRequest()]);
    if (companyResult.status === "fulfilled") setCompany(companyResult.value);
    if (jobsResult.status === "fulfilled") setJobs(jobsResult.value);
    const failure = companyResult.status === "rejected" ? companyResult.reason : jobsResult.status === "rejected" ? jobsResult.reason : null;
    if (failure) setError(errorMessage(failure));
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const jobSummary = useMemo(() => jobs.reduce((summary, job) => {
    summary[job.status] += 1;
    if (job.type === "internship") summary.internships += 1;
    return summary;
  }, { published: 0, draft: 0, closed: 0, internships: 0 }), [jobs]);
  const stats = [
    { label: "Published roles", value: jobSummary.published, icon: BriefcaseBusiness, tone: "teal" },
    { label: "Drafts", value: jobSummary.draft, icon: FileText, tone: "blue" },
    { label: "Closed roles", value: jobSummary.closed, icon: CircleAlert, tone: "slate" },
    { label: "Internships", value: jobSummary.internships, icon: Sparkles, tone: "amber" },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[.16em] text-bridge">Recruiter workspace</p>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Welcome, {user?.name?.trim().split(/\s+/)[0] || "Recruiter"}</h1>
          <p className="mt-1 text-ink-soft">{company ? `Hiring dashboard for ${company.name}` : "Your hiring activity and company setup, all in one place."}</p>
        </div>
        {company && <Link to="/recruiter/jobs/create" className="btn-primary w-full justify-center sm:w-auto">Post a job <ArrowRight className="h-4 w-4" aria-hidden /></Link>}
      </div>
      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"><span>Some dashboard information could not be loaded: {error}</span><button onClick={() => void load()} className="font-semibold underline underline-offset-2">Try again</button></div>}
      {loading && <div role="status" className="rounded-xl border border-line bg-paper p-5 text-sm text-ink-soft">Loading your hiring overview…</div>}
      {company === null && (
        <div className="relative overflow-hidden rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-teal-50 p-5 sm:p-7">
          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-4"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white text-bridge shadow-sm"><Building2 className="h-6 w-6" aria-hidden /></span><div><h2 className="text-lg font-bold">Set up your company profile</h2><p className="mt-1 max-w-xl text-sm text-ink-soft">Add your company details to publish job openings and help candidates learn about your team.</p></div></div>
            <Link to="/recruiter/profile" className="btn-primary w-full justify-center sm:w-auto">Create company profile <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </div>
        </div>
      )}
      <section aria-labelledby="activity-heading">
        <div className="mb-3 flex items-center justify-between"><h2 id="activity-heading" className="text-base font-bold">Hiring activity</h2><Link to="/recruiter/jobs" className="inline-flex items-center gap-1 text-sm font-semibold text-bridge hover:underline">Manage jobs <ArrowRight className="h-4 w-4" aria-hidden /></Link></div>
        <dl className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="flex min-w-0 items-center gap-4 rounded-xl border border-line bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:p-5">
            <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${tone === "teal" ? "bg-bridge-tint text-bridge-dark" : tone === "blue" ? "bg-blue-50 text-blue-700" : tone === "amber" ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600"}`}><Icon className="h-5 w-5" aria-hidden /></span>
            <div className="min-w-0"><dt className="text-sm text-ink-soft">{label}</dt><dd className="text-2xl font-extrabold tabular-nums">{loading ? "—" : value}</dd></div>
          </div>
        ))}
        </dl>
      </section>
      {company && jobs.length === 0 && !loading && !error && <div className="rounded-xl border border-dashed border-line bg-paper/70 p-5 text-sm"><p className="font-semibold">Ready to meet your next great candidate?</p><p className="mt-1 text-ink-soft">Create your first opening and start receiving applications.</p><Link to="/recruiter/jobs/create" className="mt-3 inline-flex items-center gap-2 font-semibold text-bridge hover:underline">Create your first job <ArrowRight className="h-4 w-4" aria-hidden /></Link></div>}
    </div>
  );
}

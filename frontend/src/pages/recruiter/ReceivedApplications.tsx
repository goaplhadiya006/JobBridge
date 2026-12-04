import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CardSkeletons } from "@/components/JobCard";
import Pagination from "@/components/Pagination";
import ScoreBadge from "@/components/ScoreBadge";
import StatusBadge from "@/components/StatusBadge";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { errorMessage } from "@/services/api";
import { archiveReceivedApplicationRequest, rankApplicationsRequest, receivedApplicationsRequest, setApplicationStatusRequest } from "@/services/applicationService";
import { myJobsRequest } from "@/services/jobService";
import type { Application, CandidateRankingResult, Job, Pagination as P, RankedCandidate } from "@/types";
import { useToast } from "@/contexts/ToastContext";
import { RECRUITER_APPLICATION_STATUS_OPTIONS, timeAgo } from "@/utils/format";

export default function ReceivedApplications() {
  const toast = useToast();
  const [items, setItems] = useState<Application[]>([]);
  const [ranked, setRanked] = useState<RankedCandidate[]>([]);
  const [rankingCriteria, setRankingCriteria] = useState<CandidateRankingResult["jobCriteria"] | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [pagination, setPagination] = useState<P | null>(null);
  const [jobId, setJobId] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("recent");
  const [rankingSort, setRankingSort] = useState("fit");
  const [view, setView] = useState<"applications" | "ranking">("applications");
  const [page, setPage] = useState(1);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [shortlisting, setShortlisting] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  useEffect(() => { myJobsRequest().then(setJobs).catch(() => setJobs([])); }, []);
  const load = useCallback(async () => {
    setState("loading");
    setError("");
    try {
      if (view === "ranking") {
        if (!jobId) { setRanked([]); setPagination(null); setState("ready"); return; }
        const r = await rankApplicationsRequest({ jobId, status: status || undefined, sort: rankingSort === "recent" ? "recent" : "fit", page });
        setRanked(r.candidates); setPagination(r.pagination); setRankingCriteria(r.jobCriteria);
      } else {
        const r = await receivedApplicationsRequest({ jobId, status, sort, page }); setItems(r.applications); setPagination(r.pagination);
      }
      setState("ready");
    }
    catch (e) { setError(errorMessage(e)); setState("error"); }
  }, [jobId, status, sort, rankingSort, page, view]);
  useEffect(() => { load(); }, [load]);

  async function shortlist(candidate: RankedCandidate) {
    setShortlisting(candidate.applicationId);
    try {
      await setApplicationStatusRequest(candidate.applicationId, "shortlisted");
      setRanked((current) => current.map((item) => item.applicationId === candidate.applicationId ? { ...item, status: "shortlisted" } : item));
      toast.success("Candidate shortlisted. The decision was recorded and the candidate was notified.");
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setShortlisting(null); }
  }

  async function removeApplication(application: Application) {
    const confirmed = window.confirm("Remove this application from your Applications inbox? The candidate's application and status history will be preserved.");
    if (!confirmed) return;
    setRemoving(application._id);
    try {
      await archiveReceivedApplicationRequest(application._id);
      setItems((current) => current.filter((item) => item._id !== application._id));
      setPagination((current) => current ? { ...current, total: Math.max(0, current.total - 1), pages: Math.ceil(Math.max(0, current.total - 1) / current.limit) } : current);
      toast.success("Application removed from your inbox. Candidate history is preserved.");
      if (items.length === 1 && page > 1) setPage(page - 1);
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setRemoving(null); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-2xl font-extrabold">Applications</h1><p className="mt-1 text-sm text-ink-soft">Review candidates for your company's jobs.</p></div><button type="button" className={view === "ranking" ? "btn-primary" : "btn-ghost"} disabled={!jobId} onClick={() => { setPage(1); setView((current) => current === "ranking" ? "applications" : "ranking"); }}>{view === "ranking" ? "Back to applications" : "Compare candidates"}</button></div>
      <div className="flex flex-wrap gap-3">
        <label><span className="sr-only">Job</span>
          <select className="input" value={jobId} onChange={(e) => { setJobId(e.target.value); setPage(1); }}>
            <option value="">All jobs</option>{jobs.map((j) => <option key={j._id} value={j._id}>{j.title}</option>)}
          </select>
        </label>
        <label><span className="sr-only">Status</span>
          <select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All statuses</option>{RECRUITER_APPLICATION_STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label><span className="sr-only">Sort by</span>
          <select className="input" value={view === "ranking" ? rankingSort : sort} onChange={(e) => { if (view === "ranking") setRankingSort(e.target.value === "recent" ? "recent" : "fit"); else setSort(e.target.value); setPage(1); }}>
            <option value="recent">Newest first</option><option value={view === "ranking" ? "fit" : "match"}>{view === "ranking" ? "Best criteria fit first" : "Best AI match first"}</option>
          </select>
        </label>
      </div>
      {state === "loading" && <CardSkeletons count={3} />}
      {state === "error" && <ErrorState message={error} onRetry={load} />}
      {view === "ranking" && jobId && state === "ready" && <><p className="rounded-lg border border-bridge/20 bg-bridge-tint/50 p-3 text-sm text-ink-soft">Listed job skills are compared with candidates’ current profile skills. Saved structured AI experience and qualification comparisons are used when current. Text similarity, candidate preferences, names, and contact details are excluded. Use this as decision support; it is not a hiring probability or an automatic decision. Candidates with insufficient or stale data appear unranked or with reduced criteria coverage.</p>{rankingCriteria && <section className="rounded-lg border border-line bg-white p-4"><h2 className="font-bold">{rankingCriteria.title}: listed criteria</h2><dl className="mt-2 grid gap-2 text-sm sm:grid-cols-3"><div><dt className="font-semibold">Required skills</dt><dd className="mt-1 text-ink-soft">{rankingCriteria.skills.length ? rankingCriteria.skills.join(", ") : "None listed"}</dd></div><div><dt className="font-semibold">Experience</dt><dd className="mt-1 text-ink-soft">{rankingCriteria.minExperienceYears > 0 ? `${rankingCriteria.minExperienceYears}+ years` : rankingCriteria.experienceLevel}</dd></div><div><dt className="font-semibold">Qualification</dt><dd className="mt-1 text-ink-soft">{rankingCriteria.educationLevel === "any" ? "Any level" : rankingCriteria.educationLevel}</dd></div></dl></section>}</>}
      {view === "ranking" && !jobId && state === "ready" && <EmptyState title="Choose one of your jobs">Select a job above to compare its applicants against the listed criteria.</EmptyState>}
      {state === "ready" && view === "applications" && items.length === 0 && <EmptyState title="No applications yet">Applications appear here when candidates apply to your jobs.</EmptyState>}
      {state === "ready" && view === "ranking" && jobId && ranked.length === 0 && <EmptyState title="No candidates to compare">No applications match this job and status filter.</EmptyState>}
      {state === "ready" && view === "applications" && items.length > 0 && (
        <ul className="space-y-3">
          {items.map((a) => {
            const c = typeof a.user === "string" ? null : a.user;
            return (
              <li key={a._id} className="rounded-lg border border-line bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link to={`/recruiter/applications/${a._id}`} className="font-bold hover:text-bridge">{c?.name ?? "Candidate"}</Link>
                    <p className="text-sm text-ink-soft">{c?.headline || c?.email}</p>
                    <p className="mt-1 text-xs text-ink-soft">For {a.job.title} · {timeAgo(a.createdAt)}</p>
                  </div>
                  <div className="flex items-center gap-2"><ScoreBadge score={a.matchScore} /><StatusBadge status={a.status} /></div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3"><Link to={`/recruiter/applications/${a._id}`} className="inline-flex min-h-10 items-center rounded-lg bg-bridge-tint px-3 py-2 text-sm font-semibold text-bridge-dark hover:bg-bridge-tint/70">Review application &amp; schedule interview</Link><button type="button" className="btn-ghost text-red-700 hover:bg-red-50 hover:text-red-800" disabled={removing === a._id} onClick={() => void removeApplication(a)} aria-label={`Remove ${c?.name ?? "candidate"}'s application from your inbox`}>{removing === a._id ? "Removing…" : "Delete"}</button></div>
              </li>
            );
          })}
        </ul>
      )}
      {state === "ready" && view === "ranking" && ranked.length > 0 && <ol className="space-y-3" aria-label="Candidates ranked against job criteria">
        {ranked.map((candidate) => {
          const criteria = [
            ["Required skills", candidate.criteria.skills],
            ["Relevant experience", candidate.criteria.experience],
            ["Qualifications", candidate.criteria.qualifications],
          ] as const;
          const closed = ["selected", "rejected", "withdrawn"].includes(candidate.status);
          return <li key={candidate.applicationId} className="rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wide text-bridge">{candidate.score === null ? "Unranked" : `Criteria rank #${candidate.rank}`}</p><Link to={`/recruiter/applications/${candidate.applicationId}`} className="mt-1 inline-block font-bold hover:text-bridge">Review candidate {candidate.rank}</Link><p className="text-sm text-ink-soft">Applied {timeAgo(candidate.createdAt)}</p></div><div className="flex items-center gap-2"><span className="rounded-full bg-paper px-3 py-1 text-sm font-bold text-ink">{candidate.score === null ? "No score" : `${candidate.score}% criteria fit`}</span><StatusBadge status={candidate.status} /></div></div>
            <p className="mt-3 text-xs text-ink-soft">{candidate.criteriaCoverage} · Scores summarize fit to listed job criteria; they are not hiring probabilities.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">{criteria.map(([label, criterion]) => <section key={label} className="rounded-lg bg-paper/70 p-3"><div className="flex justify-between gap-2 text-sm"><h3 className="font-semibold">{label}</h3><span className="font-bold">{criterion.score === null ? "Unavailable" : `${Math.round(criterion.score)}%`}</span></div>{criterion.score !== null && <div className="mt-2 h-2 overflow-hidden rounded-full bg-white" role="progressbar" aria-label={`${label} criteria score`} aria-valuenow={Math.round(criterion.score)} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-bridge" style={{ width: `${Math.max(0, Math.min(100, criterion.score))}%` }} /></div>}{criterion.label && <p className="mt-1 text-xs text-ink-soft">{criterion.label}</p>}</section>)}</div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2"><section><h3 className="text-sm font-semibold">Matched requirements</h3>{candidate.matchedRequirements.length ? <ul className="mt-1 flex flex-wrap gap-1.5">{candidate.matchedRequirements.map((requirement) => <li key={requirement} className="rounded bg-bridge-tint px-2 py-1 text-xs font-semibold text-bridge-dark">{requirement}</li>)}</ul> : <p className="mt-1 text-sm text-ink-soft">No requirements were confirmed from the saved comparison.</p>}</section><section><h3 className="text-sm font-semibold">Missing requirements / review points</h3>{candidate.missingRequirements.length ? <ul className="mt-1 flex flex-wrap gap-1.5">{candidate.missingRequirements.map((requirement) => <li key={requirement} className="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-800">{requirement}</li>)}</ul> : <p className="mt-1 text-sm text-ink-soft">No missing requirements were recorded.</p>}</section></div>
            {candidate.uncertainty.length > 0 && <details className="mt-4 rounded-md border border-line px-3 py-2 text-sm"><summary className="cursor-pointer font-semibold">Data gaps and uncertainty ({candidate.uncertainty.length})</summary><ul className="mt-2 list-disc space-y-1 pl-5 text-ink-soft">{candidate.uncertainty.map((item) => <li key={item}>{item}</li>)}</ul></details>}
            <div className="mt-4 flex flex-wrap items-center gap-2"><Link to={`/recruiter/applications/${candidate.applicationId}`} className="btn-ghost">Review full application</Link>{candidate.status !== "shortlisted" && <button type="button" className="btn-primary" disabled={closed || shortlisting === candidate.applicationId} onClick={() => void shortlist(candidate)}>{shortlisting === candidate.applicationId ? "Saving…" : "Manually shortlist"}</button>}</div>
          </li>;
        })}
      </ol>}
      {pagination && <Pagination p={pagination} onPage={setPage} />}
    </div>
  );
}

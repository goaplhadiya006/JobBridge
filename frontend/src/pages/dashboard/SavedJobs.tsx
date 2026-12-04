import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookmarkCheck, BriefcaseBusiness, Search, SlidersHorizontal, X } from "lucide-react";
import JobCard, { CardSkeletons } from "@/components/JobCard";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { useToast } from "@/contexts/ToastContext";
import { errorMessage } from "@/services/api";
import { savedJobsRequest, unsaveJobRequest } from "@/services/applicationService";
import type { Job, JobType } from "@/types";
import { typeLabel } from "@/utils/format";

export default function SavedJobs() {
  const toast = useToast();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [type, setType] = useState<JobType | "all">("all");
  const [sort, setSort] = useState<"newest" | "oldest">("newest");

  const load = useCallback(async () => {
    setState("loading");
    try { setJobs(await savedJobsRequest()); setState("ready"); } catch (e) { setError(errorMessage(e)); setState("error"); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function remove(id: string) {
    try { await unsaveJobRequest(id); setJobs((all) => all.filter((j) => j._id !== id)); toast.success("Removed from saved jobs"); }
    catch (e) { toast.error(errorMessage(e)); }
  }

  const filteredJobs = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return jobs.filter((job) => {
      const matchesType = type === "all" || job.type === type;
      const haystack = [job.title, job.company?.name, job.location, ...job.skills].filter(Boolean).join(" ").toLocaleLowerCase();
      return matchesType && (!needle || haystack.includes(needle));
    }).sort((a, b) => {
      const dateA = new Date(a.publishedAt ?? a.createdAt).getTime();
      const dateB = new Date(b.publishedAt ?? b.createdAt).getTime();
      return sort === "newest" ? dateB - dateA : dateA - dateB;
    });
  }, [jobs, query, sort, type]);
  const hasFilters = Boolean(query.trim() || type !== "all");
  const clearFilters = () => { setQuery(""); setType("all"); };

  return (
    <div className="candidate-tool candidate-tool--saved space-y-5">
      <header className="candidate-tool__heading flex flex-wrap items-end justify-between gap-4"><div><p className="candidate-tool__eyebrow">Your shortlist</p><h1 className="text-2xl font-extrabold">Saved jobs</h1><p className="mt-1 text-sm text-ink-soft">Keep promising roles close and pick up your search whenever you’re ready.</p></div>{state === "ready" && <div className="candidate-saved__count"><BookmarkCheck size={17} aria-hidden /><strong>{jobs.length}</strong><span>{jobs.length === 1 ? "saved role" : "saved roles"}</span></div>}</header>
      {state === "ready" && jobs.length > 0 && <section className="candidate-saved__filters" aria-label="Filter saved jobs"><label className="candidate-saved__search"><Search size={17} aria-hidden /><span className="sr-only">Search saved jobs</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search title, company, location, or skill" /><button type="button" aria-label="Clear search" onClick={() => setQuery("")} disabled={!query}><X size={16} aria-hidden /></button></label><label className="candidate-saved__select"><SlidersHorizontal size={16} aria-hidden /><span className="sr-only">Filter by job type</span><select value={type} onChange={(event) => setType(event.target.value as JobType | "all")}><option value="all">All job types</option>{(["full_time", "part_time", "contract", "internship"] as JobType[]).map((item) => <option key={item} value={item}>{typeLabel(item)}</option>)}</select></label><label className="candidate-saved__select"><span className="sr-only">Sort saved jobs</span><select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="newest">Recently posted</option><option value="oldest">Oldest posted</option></select></label></section>}
      {state === "ready" && jobs.length > 0 && <div className="candidate-saved__results" aria-live="polite">Showing {filteredJobs.length} of {jobs.length} saved {jobs.length === 1 ? "role" : "roles"}{hasFilters && <button type="button" onClick={clearFilters}>Clear filters</button>}</div>}
      {state === "loading" && <CardSkeletons count={3} />}
      {state === "error" && <ErrorState message={error} onRetry={load} />}
      {state === "ready" && jobs.length === 0 && <EmptyState title="No saved jobs"><Link className="text-bridge hover:underline" to="/jobs">Find something to save</Link></EmptyState>}
      {state === "ready" && jobs.length > 0 && filteredJobs.length === 0 && <EmptyState title="No saved jobs match these filters"><button type="button" className="text-bridge underline" onClick={clearFilters}>Clear filters</button></EmptyState>}
      {state === "ready" && filteredJobs.map((j) => (
        <div key={j._id} className="candidate-saved__job">
          <div className="candidate-saved__job-icon" aria-hidden="true"><BriefcaseBusiness size={18} /></div>
          <JobCard job={j} />
          <button className="candidate-saved__remove" type="button" onClick={() => void remove(j._id)}><X size={15} aria-hidden />Remove from saved</button>
        </div>
      ))}
    </div>
  );
}

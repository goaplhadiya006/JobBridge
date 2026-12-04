import { FormEvent, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import JobCard, { CardSkeletons } from "@/components/JobCard";
import Pagination from "@/components/Pagination";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { errorMessage } from "@/services/api";
import { JobSearch, searchJobsRequest } from "@/services/jobService";
import type { Job, Pagination as P } from "@/types";
import { EXPERIENCE_LEVELS, JOB_CATEGORIES } from "@/utils/format";
import SeoMetadata from "@/components/SeoMetadata";
import { MapPin, Search } from "lucide-react";

const KEYS = ["q", "location", "type", "category", "experienceLevel", "remote", "skills", "sort", "page"] as const;

/** One search page for both /jobs and /internships; filters live in the URL so results are shareable. */
export default function JobList({ internships = false }: { internships?: boolean }) {
  const [params, setParams] = useSearchParams();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [pagination, setPagination] = useState<P | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [q, setQ] = useState(params.get("q") ?? "");
  const [location, setLocation] = useState(params.get("location") ?? "");

  const search: JobSearch = {};
  KEYS.forEach((k) => { const v = params.get(k); if (v) search[k] = v; });
  const key = params.toString();

  const load = useCallback(async () => {
    setState("loading");
    try {
      const r = await searchJobsRequest(search, internships);
      setJobs(r.jobs); setPagination(r.pagination); setState("ready");
    } catch (e) { setError(errorMessage(e)); setState("error"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, internships]);
  useEffect(() => { load(); }, [load]);

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    Object.entries({ page: "", ...patch }).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next);
  };
  const onSubmit = (e: FormEvent) => { e.preventDefault(); update({ q: q.trim(), location: location.trim() }); };

  const title = internships ? "Internships" : "Jobs";
  return (
    <>
    <SeoMetadata title={`${title} | JobBridge`} description={internships ? "Browse internships and early-career opportunities on JobBridge." : "Search open jobs by title, skill, location, category, experience level, and work arrangement."} />
    <div className="job-search-page mx-auto max-w-6xl px-4 py-7 sm:py-10">
      <section className="job-search-hero">
        <div className="job-search-hero__copy">
          <p className="job-search-hero__eyebrow">Find your next opportunity</p>
          <h1>{internships ? "Start your career with the right internship." : "Find work that moves you forward."}</h1>
          <p className="job-search-hero__description">{internships ? "Explore hands-on roles, learn from great teams, and build experience that counts." : "Explore trusted opportunities from growing teams and companies hiring now."}</p>
        </div>
        {state === "ready" && pagination && <div className="job-search-hero__count"><strong>{pagination.total}</strong><span>{title.toLowerCase()} available</span></div>}
      </section>
      <form onSubmit={onSubmit} role="search" aria-label={`Search ${title.toLowerCase()}`} className="job-search-form">
        <div className="job-search-form__field"><Search className="job-search-form__icon" aria-hidden />
        <label><span className="sr-only">Title or skill</span><input className="input" placeholder="Title or skill" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        </div>
        <div className="job-search-form__field"><MapPin className="job-search-form__icon" aria-hidden />
        <label><span className="sr-only">Location</span><input className="input" placeholder="Location" value={location} onChange={(e) => setLocation(e.target.value)} /></label>
        </div>
        <button className="btn-primary" type="submit">Search {title.toLowerCase()}</button>
      </form>

      <div className="job-search-page__body">
        <aside aria-label="Filters" className="job-search-filters">
          <div className="job-search-filters__heading"><div><p>Refine your search</p><h2>Filters</h2></div>
            {KEYS.some((k) => k !== "page" && params.get(k)) && <button type="button" className="job-search-clear" onClick={() => { setQ(""); setLocation(""); setParams({}); }}>Clear all</button>}
          </div>
          <div className="job-search-filters__fields">
          {!internships && (
            <label className="block min-w-0"><span className="mb-1 block font-semibold">Job type</span>
              <select className="input" value={params.get("type") ?? ""} onChange={(e) => update({ type: e.target.value })}>
                <option value="">All types</option><option value="full_time">Full-time</option><option value="part_time">Part-time</option><option value="contract">Contract</option>
              </select>
            </label>
          )}
          <label className="block min-w-0"><span className="mb-1 block font-semibold">Category</span>
            <select className="input" value={params.get("category") ?? ""} onChange={(e) => update({ category: e.target.value })}>
              <option value="">All categories</option>{JOB_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label className="block min-w-0"><span className="mb-1 block font-semibold">Experience</span>
            <select className="input" value={params.get("experienceLevel") ?? ""} onChange={(e) => update({ experienceLevel: e.target.value })}>
              <option value="">Any</option>{EXPERIENCE_LEVELS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
          </label>
          <label className="block min-w-0"><span className="mb-1 block font-semibold">Sort by</span>
            <select className="input" value={params.get("sort") ?? "newest"} onChange={(e) => update({ sort: e.target.value === "newest" ? "" : e.target.value })}>
              <option value="newest">Newest</option><option value="salary">Highest pay</option>
            </select>
          </label>
          <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={params.get("remote") === "true"} onChange={(e) => update({ remote: e.target.checked ? "true" : "" })} /> Remote only</label>
          </div>
        </aside>

        <section aria-live="polite" className="job-search-results">
          <div className="job-search-results__heading"><div><p>Curated opportunities</p><h2>Open {title.toLowerCase()}</h2></div>{state === "ready" && pagination && <span>{pagination.total} results</span>}</div>
          {state === "loading" && <CardSkeletons />}
          {state === "error" && <ErrorState message={error} onRetry={load} />}
          {state === "ready" && jobs.length === 0 && <EmptyState title={`No ${title.toLowerCase()} match your search`}>Try fewer filters or a different keyword.</EmptyState>}
          {state === "ready" && jobs.length > 0 && pagination && (
            <>
              <div className="job-search-results__list">{jobs.map((j) => <JobCard key={j._id} job={j} variant="search" />)}</div>
              <Pagination p={pagination} onPage={(n) => update({ page: String(n) })} />
            </>
          )}
        </section>
      </div>
    </div>
    </>
  );
}

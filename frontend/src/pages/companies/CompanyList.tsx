import { FormEvent, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck, Building2, MapPin, Search, ArrowUpRight, BriefcaseBusiness } from "lucide-react";
import Pagination from "@/components/Pagination";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { CardSkeletons } from "@/components/JobCard";
import { errorMessage } from "@/services/api";
import { listCompaniesRequest } from "@/services/jobService";
import type { Company, Pagination as P } from "@/types";
import SeoMetadata from "@/components/SeoMetadata";

export default function CompanyList() {
  const [q, setQ] = useState("");
  const [applied, setApplied] = useState("");
  const [page, setPage] = useState(1);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [pagination, setPagination] = useState<P | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setState("loading");
    try {
      const r = await listCompaniesRequest({ q: applied, page: String(page) });
      setCompanies(r.companies); setPagination(r.pagination); setState("ready");
    } catch (e) { setError(errorMessage(e)); setState("error"); }
  }, [applied, page]);
  useEffect(() => { load(); }, [load]);

  const onSubmit = (e: FormEvent) => { e.preventDefault(); setPage(1); setApplied(q.trim()); };

  return (
    <>
    <SeoMetadata title="Companies Hiring | JobBridge" description="Explore companies hiring on JobBridge and browse their open jobs and internships." />
    <div className="company-directory mx-auto max-w-6xl px-4 py-7 sm:py-10">
      <section className="company-directory__hero">
        <div className="company-directory__hero-copy">
          <p className="company-directory__eyebrow">Meet the teams behind the opportunities</p>
          <h1>Find a company where you can do your best work.</h1>
          <p>Explore verified employers, learn what they do, and discover open roles that match your next step.</p>
        </div>
        <div className="company-directory__hero-art" aria-hidden="true"><Building2 /><span /><span /><span /></div>
        {state === "ready" && pagination && <div className="company-directory__count"><strong>{pagination.total}</strong><span>companies on JobBridge</span></div>}
      </section>
      <form onSubmit={onSubmit} role="search" aria-label="Search companies" className="company-directory__search">
        <label><span className="sr-only">Company name</span><Search aria-hidden="true" /><input placeholder="Search by company or industry" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <button className="btn-primary" type="submit">Search companies</button>
      </form>
      {applied && <div className="company-directory__query">Showing companies matching <strong>&ldquo;{applied}&rdquo;</strong><button type="button" onClick={() => { setQ(""); setApplied(""); setPage(1); }}>Clear search</button></div>}
      <div className="company-directory__results" aria-live="polite">
        <div className="company-directory__results-head"><div><p>Explore employers</p><h2>Companies on JobBridge</h2></div>{state === "ready" && pagination && <span>{pagination.total} results</span>}</div>
        {state === "loading" && <CardSkeletons />}
        {state === "error" && <ErrorState message={error} onRetry={load} />}
        {state === "ready" && companies.length === 0 && <EmptyState title="No companies found">Companies appear here once recruiters create a profile.</EmptyState>}
        {state === "ready" && companies.length > 0 && (
          <ul className="company-directory__grid">
            {companies.map((c) => (
              <li key={c._id} className="company-directory__card">
                <div className="company-directory__card-top"><span className="company-directory__mark" aria-hidden="true">{c.name.trim().charAt(0).toUpperCase()}</span><Building2 className="company-directory__building" aria-hidden="true" /></div>
                <div className="company-directory__name-row"><h3><Link to={`/companies/${c.slug}`}>{c.name}</Link></h3>{c.isVerified && <span className="company-directory__verified"><BadgeCheck aria-hidden="true" /> Verified</span>}</div>
                {c.industry && <p className="company-directory__industry">{c.industry}</p>}
                {c.location && <p className="company-directory__location"><MapPin aria-hidden="true" />{c.location}</p>}
                <div className="company-directory__card-footer"><span><BriefcaseBusiness aria-hidden="true" />{c.openJobs ?? 0} open {c.openJobs === 1 ? "role" : "roles"}</span><Link to={`/companies/${c.slug}`} aria-label={`Explore ${c.name}`}><span>Explore</span><ArrowUpRight aria-hidden="true" /></Link></div>
              </li>
            ))}
          </ul>
        )}
        {pagination && <Pagination p={pagination} onPage={setPage} />}
      </div>
    </div>
    </>
  );
}

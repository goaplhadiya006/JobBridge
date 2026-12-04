import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, BadgeCheck, BriefcaseBusiness, Building2, CheckCircle2, FileText, Search, MapPin, Sparkles, Target, UserPlus, Upload, Send } from "lucide-react";
import JobCard, { CardSkeletons } from "@/components/JobCard";
import { listCompaniesRequest, searchJobsRequest } from "@/services/jobService";
import type { Company, Job } from "@/types";
import SeoMetadata from "@/components/SeoMetadata";

/** Loads one landing-page section. A failed request only hides that section, so the home page never breaks. */
function useSection<T>(load: () => Promise<T>, fallback: T) {
  const [data, setData] = useState<T>(fallback);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => { let live = true; load().then((d) => { if (live) { setData(d); setState("ready"); } }).catch(() => { if (live) setState("error"); }); return () => { live = false; }; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { data, state };
}

function SectionHead({ title, intro, to, link }: { title: string; intro?: string; to?: string; link?: string }) {
  return (
    <div className="home-section-head mb-5 flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 className="text-2xl font-bold">{title}</h2>
        {intro && <p className="mt-1 max-w-2xl text-ink-soft">{intro}</p>}
      </div>
      {to && link && <Link to={to} className="inline-flex items-center gap-1 text-sm font-semibold text-bridge hover:underline">{link} <ArrowRight className="h-4 w-4" aria-hidden /></Link>}
    </div>
  );
}

export default function Home() {
  const [q, setQ] = useState("");
  const [location, setLocation] = useState("");
  const navigate = useNavigate();
  const jobs = useSection(() => searchJobsRequest({ sort: "newest" }).then((r) => r.jobs), [] as Job[]);
  const internships = useSection(() => searchJobsRequest({ sort: "newest" }, true).then((r) => r.jobs), [] as Job[]);
  const companies = useSection(() => listCompaniesRequest({}).then((r) => r.companies), [] as Company[]);
  // Popular skills are counted from the openings that were just loaded, so they always reflect the real listings.
  const popularSkills = useMemo(() => {
    const count = new Map<string, number>();
    [...jobs.data, ...internships.data].forEach((j) => j.skills.forEach((k) => count.set(k, (count.get(k) ?? 0) + 1)));
    return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 14);
  }, [jobs.data, internships.data]);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (location.trim()) params.set("location", location.trim());
    const qs = params.toString();
    navigate(qs ? `/jobs?${qs}` : "/jobs");
  }

  return (
    <>
    <SeoMetadata title="Find Jobs and Internships | JobBridge" description="Explore jobs and internships, compare your skills with open roles, and find your next career opportunity on JobBridge." />
    <div className="home-page mx-auto max-w-6xl px-4 pb-16">
      <section className="home-hero">
        <div className="home-hero__content">
          <p className="home-hero__eyebrow"><Sparkles size={15} aria-hidden /> A clearer way to find your next role</p>
          <h1>Find work that moves <span>you forward.</span></h1>
          <p className="home-hero__description">Explore real openings, understand how your skills match, and plan your next career step with JobBridge.</p>
          <form onSubmit={onSubmit} role="search" className="home-search">
            <label className="relative">
              <span className="sr-only">Job title or skill</span>
              <Search className="home-search__icon" aria-hidden />
              <input className="input" placeholder="Job title or skill" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <label className="relative">
              <span className="sr-only">Location</span>
              <MapPin className="home-search__icon" aria-hidden />
              <input className="input" placeholder="City, region, or remote" value={location} onChange={(e) => setLocation(e.target.value)} />
            </label>
            <button className="btn-primary" type="submit">Find jobs <ArrowRight size={17} aria-hidden /></button>
          </form>
          <div className="home-hero__links"><Link to="/jobs">Browse all jobs</Link><span aria-hidden>·</span><Link to="/internships">Explore internships</Link></div>
        </div>
        <aside className="home-hero__visual" aria-label="JobBridge career tools">
          <div className="home-hero__visual-orbit" aria-hidden="true"><span /><span /><i /></div>
          <div className="home-hero__visual-card">
            <p className="home-hero__visual-label"><BriefcaseBusiness size={15} aria-hidden /> YOUR CAREER, IN ONE PLACE</p>
            <h2>Make your next move with confidence.</h2>
            <ul>
              <li><CheckCircle2 aria-hidden /><span><strong>Find relevant roles</strong><small>Search jobs and internships in one place.</small></span></li>
              <li><CheckCircle2 aria-hidden /><span><strong>See your skills match</strong><small>Understand what fits and where to grow.</small></span></li>
              <li><CheckCircle2 aria-hidden /><span><strong>Keep building</strong><small>Use practical tools for your career journey.</small></span></li>
            </ul>
            <Link to="/register" className="home-hero__cta">Create your free account <ArrowRight size={16} aria-hidden /></Link>
          </div>
        </aside>
      </section>

      <section className="home-section home-section--jobs mt-14">
        <SectionHead title="Featured jobs" intro="The newest openings from verified and new companies." to="/jobs" link="Browse all jobs" />
        {jobs.state === "loading" ? <CardSkeletons /> : jobs.state === "error" ? <p className="text-ink-soft">Jobs could not be loaded right now. <Link to="/jobs" className="font-semibold text-bridge hover:underline">Open the jobs page</Link>.</p>
          : jobs.data.length === 0 ? <p className="text-ink-soft">No jobs are open at the moment. Please check back soon.</p>
          : <div className="home-job-grid grid gap-4 md:grid-cols-2">{jobs.data.slice(0, 6).map((j) => <JobCard key={j._id} job={j} />)}</div>}
      </section>

      <section className="home-section home-section--internships mt-14">
        <SectionHead title="Latest internships" intro="Start your career with a learning-focused role." to="/internships" link="Browse all internships" />
        {internships.state === "loading" ? <CardSkeletons /> : internships.state === "error" ? <p className="text-ink-soft">Internships could not be loaded right now.</p>
          : internships.data.length === 0 ? <p className="text-ink-soft">No internships are open at the moment.</p>
          : <div className="home-job-grid grid gap-4 md:grid-cols-2">{internships.data.slice(0, 4).map((j) => <JobCard key={j._id} job={j} />)}</div>}
      </section>

      <section className="home-section home-section--companies mt-14">
        <SectionHead title="Top companies" intro="Companies hiring on JobBridge right now." to="/companies" link="See all companies" />
        {companies.state === "loading" ? <CardSkeletons /> : companies.state === "error" ? <p className="text-ink-soft">Companies could not be loaded right now.</p>
          : companies.data.length === 0 ? <p className="text-ink-soft">No companies have joined yet.</p>
          : <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {companies.data.slice(0, 6).map((c) => (
                <li key={c._id}>
                  <Link to={`/companies/${c.slug}`} className="home-company-card flex h-full flex-col rounded-lg border border-line bg-white p-5 hover:border-bridge">
                    <span className="flex items-center gap-2 font-bold"><Building2 className="h-4 w-4 text-ink-soft" aria-hidden />{c.name}{c.isVerified && <BadgeCheck className="h-4 w-4 text-bridge" aria-label="Verified company" />}</span>
                    <span className="mt-1 text-sm text-ink-soft">{[c.industry, c.location].filter(Boolean).join(" · ")}</span>
                    {typeof c.openJobs === "number" && <span className="mt-3 text-sm font-semibold text-bridge-dark">{c.openJobs} open {c.openJobs === 1 ? "role" : "roles"}</span>}
                  </Link>
                </li>
              ))}
            </ul>}
      </section>

      <section className="home-section home-section--tools mt-14">
        <SectionHead title="Let AI do the matching" intro="Three tools that work from your own resume and profile, not from a fixed list." />
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { icon: Target, title: "AI job matching", text: "Open any job and see your match score, the skills you already have and the ones that are missing. It combines text similarity with a skill comparison." },
            { icon: FileText, title: "Resume analyzer", text: "Upload a PDF resume to get a score, the skills found in it, a predicted career category, and concrete ways to improve it." },
            { icon: Sparkles, title: "Skill gap analysis", text: "Pick a target job and see which skills to learn first, ordered by how much they matter for that role." },
          ].map(({ icon: Icon, title, text }) => (
            <article key={title} className="home-tool-card rounded-lg border border-line bg-white p-5">
              <Icon className="h-6 w-6 text-bridge" aria-hidden />
              <h3 className="mt-3 font-bold">{title}</h3>
              <p className="mt-1 text-sm text-ink-soft">{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="home-section home-section--steps mt-14">
        <SectionHead title="How it works" />
        <ol className="grid gap-4 md:grid-cols-4">
          {[
            { icon: UserPlus, title: "Create your account", text: "Sign up as a job seeker or a recruiter." },
            { icon: Upload, title: "Upload your resume", text: "Get your resume score and detected skills." },
            { icon: Target, title: "See your matches", text: "Check your match and missing skills for each job." },
            { icon: Send, title: "Apply and track", text: "Apply in one click and follow your application status." },
          ].map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="home-step-card rounded-lg border border-line bg-white p-5">
              <span className="flex items-center gap-2 text-sm font-semibold text-bridge-dark"><Icon className="h-4 w-4" aria-hidden />Step {i + 1}</span>
              <h3 className="mt-2 font-bold">{title}</h3>
              <p className="mt-1 text-sm text-ink-soft">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      {popularSkills.length > 0 && (
        <section className="home-section home-section--skills mt-14">
          <SectionHead title="Popular skills" intro="The skills asked for most often in the openings listed above." />
          <ul className="flex flex-wrap gap-2">
            {popularSkills.map(([skill, n]) => (
              <li key={skill}><Link to={`/jobs?q=${encodeURIComponent(skill)}`} className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1 text-sm hover:border-bridge">{skill}<span className="text-xs text-ink-soft">{n}</span></Link></li>
            ))}
          </ul>
        </section>
      )}

      <section className="home-final-cta mt-14 rounded-lg bg-bridge-tint p-8 text-center">
        <h2 className="text-2xl font-bold">Ready to find your next role?</h2>
        <p className="mx-auto mt-2 max-w-xl text-ink-soft">Create a free account, upload your resume and see which jobs fit you best.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link to="/register" className="btn-primary">Create a free account</Link>
          <Link to="/jobs" className="btn-ghost">Browse jobs</Link>
        </div>
      </section>
    </div>
    </>
  );
}

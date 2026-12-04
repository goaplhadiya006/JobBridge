import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, CheckCircle2, RefreshCw } from "lucide-react";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { Outcome, skillGapRequest } from "@/services/skillGapService";
import type { GapMissingSkill, GapPriority, SkillGapResponse } from "@/types";
import { JOB_CATEGORIES } from "@/utils/format";
import { scoreBar, scoreText } from "@/utils/match";

const PRIORITY: Record<GapPriority, { label: string; cls: string }> = {
  high: { label: "High priority", cls: "bg-red-50 text-red-800" },
  medium: { label: "Medium priority", cls: "bg-amber-50 text-amber-800" },
  low: { label: "Low priority", cls: "bg-paper text-ink-soft" },
};
const Badge = ({ p }: { p: GapPriority }) => <span className={`rounded px-2 py-0.5 text-xs font-semibold ${PRIORITY[p].cls}`}>{PRIORITY[p].label}</span>;
const Bar = ({ value }: { value: number }) => <div className="h-2 rounded bg-paper" role="presentation"><div className={`h-2 rounded ${scoreBar(value)}`} style={{ width: `${value}%` }} /></div>;

function demandText(m: GapMissingSkill, total: number) {
  if (total === 1) return m.jobsRequiring ? "Listed in this job" : "Mentioned in this job";
  return m.jobsRequiring ? `Listed in ${m.jobsRequiring} of ${total} jobs` : `Mentioned in ${m.jobsMentioning} of ${total} jobs`;
}

function Result({ data }: { data: SkillGapResponse }) {
  const { gap, target } = data;
  const titleOf = (id: string | null) => target.jobs.find((j) => j.id === id);
  if (!gap) return <EmptyState title="Nothing to compare yet">{data.message ?? "There are no open jobs to compare with right now."} <Link className="text-bridge underline" to="/jobs">Browse all jobs</Link></EmptyState>;
  const total = gap.targetJobs;
  return (
    <div className="skill-gap-results">
      <section className="skill-gap-coverage rounded-lg border border-line bg-white p-5" aria-labelledby="cov-h">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h2 id="cov-h" className="font-bold">Skill coverage</h2><p className="text-sm text-ink-soft">{gap.summary}</p></div>
          {gap.coverage !== null && <p className={`text-3xl font-extrabold ${scoreText(gap.coverage)}`} aria-label={`${Math.round(gap.coverage)} percent of the skills covered`}>{Math.round(gap.coverage)}%</p>}
        </div>
        {gap.coverage !== null && <div className="mt-3"><Bar value={gap.coverage} /></div>}
        <p className="mt-3 text-xs text-ink-soft">Compared against {total} open {total === 1 ? "job" : "jobs"} using your profile and analysed resume.</p>
        <details className="skill-gap-more-list"><summary>See jobs and how coverage is calculated</summary><p className="mt-2 text-xs text-ink-soft">{target.jobs.slice(0, 5).map((j, i) => <span key={j.id}>{i > 0 && ", "}<Link className="underline" to={`/jobs/${j.id}`}>{j.title}</Link>{j.matchScore !== undefined && ` (${j.matchScore}% match)`}</span>)}{target.jobs.length > 5 && ` and ${target.jobs.length - 5} more`}. A skill a recruiter listed counts fully; a skill only mentioned in the job text counts half.</p></details>
        {data.basis.notes.length > 0 && <ul className="mt-2 space-y-1 text-xs text-ink-soft">{data.basis.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      </section>

      {gap.recommendedToLearn.length > 0 && (
        <section className="skill-gap-learn rounded-lg border border-line bg-white p-5" aria-labelledby="learn-h">
          <h2 id="learn-h" className="font-bold">Recommended skills to learn</h2>
          <p className="text-sm text-ink-soft">In this order: skills that others build on come first.</p>
          <ol className="mt-3 space-y-3">
            {gap.recommendedToLearn.slice(0, 4).map((r) => (
              <li key={r.name} className="skill-gap-recommendation flex gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-bridge-tint text-xs font-bold text-bridge-dark" aria-hidden>{r.order}</span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2"><span className="font-semibold">{r.name}</span><Badge p={r.priority} />{r.isPrerequisite && <span className="rounded bg-paper px-2 py-0.5 text-xs font-semibold text-ink-soft">Prerequisite</span>}</p>
                  <p className="text-sm text-ink-soft">{r.reason}</p>
                </div>
              </li>
            ))}
          </ol>
          {gap.recommendedToLearn.length > 4 && <details className="skill-gap-more-list"><summary>See {gap.recommendedToLearn.length - 4} more recommended skills</summary><ol className="mt-2 space-y-2">{gap.recommendedToLearn.slice(4).map((r) => <li key={r.name} className="skill-gap-recommendation flex gap-3"><span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-bridge-tint text-xs font-bold text-bridge-dark" aria-hidden>{r.order}</span><div className="min-w-0"><p className="flex flex-wrap items-center gap-2"><span className="font-semibold">{r.name}</span><Badge p={r.priority} />{r.isPrerequisite && <span className="rounded bg-paper px-2 py-0.5 text-xs font-semibold text-ink-soft">Prerequisite</span>}</p><p className="text-sm text-ink-soft">{r.reason}</p></div></li>)}</ol></details>}
        </section>
      )}

      {gap.missing.length > 0 && (
        <section className="skill-gap-missing rounded-lg border border-line bg-white p-5" aria-labelledby="miss-h">
          <h2 id="miss-h" className="font-bold">Skills you are missing ({gap.missingCount})</h2>
          <ul className="mt-3 divide-y divide-line">
            {gap.missing.slice(0, 5).map((m) => (
              <li key={m.name} className="skill-gap-missing-item py-2 text-sm">
                <p className="flex flex-wrap items-center gap-2"><span className="font-semibold">{m.name}</span><Badge p={m.priority} /><span className="text-xs text-ink-soft">{m.category}</span></p>
                <p className="text-ink-soft">{demandText(m, total)}.{m.missingPrerequisites.length > 0 && ` Learn first: ${m.missingPrerequisites.join(", ")}.`}{m.buildsOn.length > 0 && ` Builds on what you know: ${m.buildsOn.join(", ")}.`}</p>
              </li>
            ))}
          </ul>
          {gap.missing.length > 5 && <details className="skill-gap-more-list"><summary>See {gap.missing.length - 5} more missing skills</summary><ul className="mt-2 divide-y divide-line">{gap.missing.slice(5).map((m) => <li key={m.name} className="skill-gap-missing-item py-2 text-sm"><p className="flex flex-wrap items-center gap-2"><span className="font-semibold">{m.name}</span><Badge p={m.priority} /><span className="text-xs text-ink-soft">{m.category}</span></p><p className="text-ink-soft">{demandText(m, total)}.{m.missingPrerequisites.length > 0 && ` Learn first: ${m.missingPrerequisites.join(", ")}.`}{m.buildsOn.length > 0 && ` Builds on what you know: ${m.buildsOn.join(", ")}.`}</p></li>)}</ul></details>}
          {gap.missingCount > gap.missing.length && <p className="mt-2 text-xs text-ink-soft">Showing the {gap.missing.length} most wanted.</p>}
        </section>
      )}

      {gap.have.length > 0 && (
        <section className="skill-gap-have rounded-lg border border-line bg-white p-5" aria-labelledby="have-h">
          <h2 id="have-h" className="font-bold">Skills you already have that these jobs want ({gap.haveCount})</h2>
          <ul className="mt-3 flex flex-wrap gap-1.5">{gap.have.slice(0, 10).map((s) => <li key={s.name} className="flex items-center gap-1 rounded bg-bridge-tint px-2 py-0.5 text-xs font-semibold text-bridge-dark"><CheckCircle2 className="h-3 w-3" aria-hidden />{s.name}</li>)}</ul>
          {gap.have.length > 10 && <details className="skill-gap-more-list"><summary>See {gap.have.length - 10} more skills</summary><ul className="mt-2 flex flex-wrap gap-1.5">{gap.have.slice(10).map((s) => <li key={s.name} className="flex items-center gap-1 rounded bg-bridge-tint px-2 py-0.5 text-xs font-semibold text-bridge-dark"><CheckCircle2 className="h-3 w-3" aria-hidden />{s.name}</li>)}</ul></details>}
        </section>
      )}

      {(gap.categories.length > 1 || gap.perJob.length > 1) && <details className="skill-gap-details">
        <summary>View skill gap by category and job</summary>
        <div className="skill-gap-details-grid">
      {gap.categories.length > 1 && (
        <section className="skill-gap-categories rounded-lg border border-line bg-white p-5" aria-labelledby="cat-h">
          <h2 id="cat-h" className="font-bold">Where the gap is</h2>
          <ul className="mt-3 space-y-3">{gap.categories.map((c) => (
            <li key={c.category} className="text-sm"><div className="mb-1 flex justify-between"><span className="font-medium">{c.category}</span><span className="text-ink-soft">{c.have} have · {c.missing} missing · {Math.round(c.coverage)}%</span></div><Bar value={c.coverage} /></li>
          ))}</ul>
        </section>
      )}

      {gap.perJob.length > 1 && (
        <section className="skill-gap-jobs rounded-lg border border-line bg-white p-5" aria-labelledby="pj-h">
          <h2 id="pj-h" className="font-bold">Jobs you are closest to</h2>
          <ul className="mt-3 divide-y divide-line">{gap.perJob.map((p, i) => {
            const j = titleOf(p.jobId);
            return (
              <li key={p.jobId ?? i} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div className="min-w-0"><p className="font-semibold">{j ? <Link className="hover:text-bridge" to={`/jobs/${j.id}`}>{j.title}</Link> : "Job"}{j?.company && <span className="font-normal text-ink-soft"> · {j.company.name}</span>}</p>
                  <p className="text-xs text-ink-soft">{p.missingRequired.length ? `Missing: ${p.missingRequired.join(", ")}${p.missingOtherCount ? ` and ${p.missingOtherCount} more` : ""}` : p.missingOtherCount ? `Missing ${p.missingOtherCount} mentioned skill${p.missingOtherCount > 1 ? "s" : ""}` : "You have every skill it asks for"}</p></div>
                {p.coverage !== null && <span className={`font-bold ${scoreText(p.coverage)}`}>{Math.round(p.coverage)}%</span>}
              </li>
            );
          })}</ul>
        </section>
      )}
        </div>
      </details>}
    </div>
  );
}

export default function SkillGap() {
  const [params, setParams] = useSearchParams();
  const jobId = params.get("jobId") ?? "";
  const category = params.get("category") ?? "";
  const [out, setOut] = useState<Outcome<SkillGapResponse> | null>(null);
  const load = useCallback(() => {
    setOut(null);
    let live = true;
    skillGapRequest({ jobId: jobId || undefined, category: category || undefined }).then((o) => { if (live) setOut(o); });
    return () => { live = false; };
  }, [jobId, category]);
  useEffect(() => load(), [load]);

  const choose = (value: string) => setParams(value ? { category: value } : {});
  const selectValue = jobId ? "__job" : category;
  const jobTitle = out?.kind === "ok" && out.data.target.kind === "job" ? out.data.target.jobs[0]?.title : undefined;

  return (
    <div className="candidate-tool candidate-tool--skill-gap">
      <div className="candidate-tool__heading skill-gap-heading flex flex-wrap items-center justify-between gap-3">
        <div><p className="candidate-tool__eyebrow">Build toward your next role</p><h1 className="text-2xl font-extrabold">Your skill gap</h1><p className="skill-gap-heading-copy">See what to learn next for the jobs you want.</p></div>
        <div className="flex gap-2">
          <label><span className="sr-only">Compare with</span>
            <select className="input" value={selectValue} onChange={(e) => e.target.value !== "__job" && choose(e.target.value)}>
              {jobId && <option value="__job">{jobTitle ? `This job: ${jobTitle}` : "This job"}</option>}
              <option value="">My best-matching jobs</option>
              {JOB_CATEGORIES.filter((c) => c !== "Other").map((c) => <option key={c} value={c}>All open {c} jobs</option>)}
            </select>
          </label>
          <button className="btn-ghost" onClick={load} disabled={!out}><RefreshCw className="h-4 w-4" aria-hidden /> Refresh</button>
        </div>
      </div>
      <p className="skill-gap-intro text-sm text-ink-soft">Recommendations are ordered by job demand and the skills that help you build toward them.</p>

      {!out && <div className="space-y-3" role="status" aria-label="Loading"><div className="h-28 animate-pulse rounded-lg bg-white" /><div className="h-48 animate-pulse rounded-lg bg-white" /></div>}
      {out?.kind === "needs_data" && <EmptyState title="Nothing to compare yet">{out.message}<div className="mt-2"><Link to="/dashboard/profile" className="text-bridge underline">Edit profile</Link> · <Link to="/dashboard/resume" className="text-bridge underline">Upload resume</Link></div></EmptyState>}
      {(out?.kind === "unavailable" || out?.kind === "error") && <ErrorState message={out.message} onRetry={load} />}
      {out?.kind === "ok" && <Result data={out.data} />}
      {out?.kind === "ok" && out.data.target.kind !== "recommended" && jobId && <Link to="/dashboard/skill-gap" className="inline-flex items-center gap-1 text-sm text-bridge underline">Compare with my best-matching jobs instead <ArrowRight className="h-3 w-3" aria-hidden /></Link>}
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Bot, Loader2 } from "lucide-react";
import { careerAssistantRequest, Outcome } from "@/services/skillGapService";
import { requestCareerGuidance } from "@/services/careerAssistantService";
import type { CareerGuidance, CareerGuidanceFocus } from "@/services/careerAssistantService";
import type { CareerAssistantData } from "@/types";
import { scoreText } from "@/utils/match";

const Chips = ({ items, empty }: { items: string[]; empty: string }) =>
  items.length ? (
    <ul className="mt-1 flex flex-wrap gap-1.5">
      {items.map((s) => (
        <li key={s} className="rounded bg-paper dark:bg-slate-800 border border-line/40 dark:border-slate-700/60 px-2 py-0.5 text-xs font-semibold text-ink dark:text-slate-300">
          {s}
        </li>
      ))}
    </ul>
  ) : (
    <p className="mt-1 text-sm text-ink-soft dark:text-slate-400">{empty}</p>
  );

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-line dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft dark:text-slate-400">{label}</p>
      <div className="mt-1">{children}</div>
    </div>
  );
}

/** "AI Career Assistant" on the dashboard: resume score, top career, best job, missing and recommended skills. Never blocks the rest of the page. */
export default function CareerAssistant() {
  const [out, setOut] = useState<Outcome<CareerAssistantData> | null>(null);
  const load = useCallback(() => {
    setOut(null);
    let live = true;
    careerAssistantRequest().then((o) => { if (live) setOut(o); });
    return () => { live = false; };
  }, []);
  useEffect(() => load(), [load]);

  return (
    <section className="rounded-lg border border-line dark:border-slate-800 bg-white dark:bg-slate-900/90 p-5 text-ink dark:text-slate-100" aria-labelledby="ca-h">
      <h2 id="ca-h" className="flex items-center gap-2 font-bold text-ink dark:text-slate-100"><Bot className="h-4 w-4 text-bridge dark:text-teal-400" aria-hidden /> AI Career Assistant</h2>
      <div className="mt-3" aria-live="polite">
        {!out && <p className="flex items-center gap-2 text-sm text-ink-soft dark:text-slate-400"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Looking at your profile and the open jobs…</p>}
        {out?.kind === "needs_data" && <p className="text-sm">{out.message} <Link to="/dashboard/profile" className="text-bridge dark:text-teal-400 underline">Edit profile</Link> · <Link to="/dashboard/resume" className="text-bridge dark:text-teal-400 underline">Upload resume</Link></p>}
        {out?.kind === "error" && <p role="alert" className="text-sm text-red-800 dark:text-red-400">{out.message} <button className="underline" onClick={load}>Try again</button></p>}
        {out?.kind === "unavailable" && <p role="status" className="text-sm text-ink-soft dark:text-slate-400">{out.message} <button className="underline" onClick={load}>Try again</button></p>}
      {out?.kind === "ok" && <Body d={out.data} />}
      </div>
    </section>
  );
}

const focusOptions: { value: CareerGuidanceFocus; label: string }[] = [
  { value: "career", label: "Career guidance" },
  { value: "resume", label: "Improve my resume" },
  { value: "interview", label: "Interview preparation" },
  { value: "roadmap", label: "Learning roadmap" },
];

export function CareerGuidanceForm() {
  const [focus, setFocus] = useState<CareerGuidanceFocus>("career");
  const [goal, setGoal] = useState("");
  const [targetRole, setTargetRole] = useState("");
  const [skills, setSkills] = useState("");
  const [guidance, setGuidance] = useState<CareerGuidance | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setGuidance(null);
    setLoading(true);
    try {
      const result = await requestCareerGuidance({
        focus,
        goal: goal.trim(),
        ...(targetRole.trim() ? { targetRole: targetRole.trim() } : {}),
        ...(skills.trim() ? { skills: skills.split(",").map((skill) => skill.trim()).filter(Boolean).slice(0, 40) } : {}),
      });
      setGuidance(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Career guidance is temporarily unavailable.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="career-guidance-panel text-ink dark:text-slate-100" aria-labelledby="guidance-form-title">
      <h2 id="guidance-form-title" className="font-semibold text-ink dark:text-slate-100">Get personalized guidance</h2>
      <p className="mt-1 text-xs text-ink-soft dark:text-slate-400">Your goal and profile facts are sent to OpenAI to prepare suggestions. Contact details and your uploaded PDF are not sent.</p>
      <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium text-ink dark:text-slate-200">What do you need help with?
          <select value={focus} onChange={(e) => setFocus(e.target.value as CareerGuidanceFocus)} className="input mt-1 h-10 w-full">
            {focusOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium text-ink dark:text-slate-200">Target role (optional)
          <input value={targetRole} onChange={(e) => setTargetRole(e.target.value)} maxLength={120} placeholder="e.g. Backend developer" className="input mt-1 h-10 w-full" />
        </label>
        <label className="text-sm font-medium text-ink dark:text-slate-200 sm:col-span-2">Your goal
          <textarea value={goal} onChange={(e) => setGoal(e.target.value)} minLength={5} maxLength={600} required rows={2} placeholder="What are you hoping to achieve?" className="input mt-1 w-full resize-y" />
        </label>
        <label className="text-sm font-medium text-ink dark:text-slate-200 sm:col-span-2">Additional skills (optional, comma-separated)
          <input value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="Python, communication, SQL" className="input mt-1 h-10 w-full" />
        </label>
        <button disabled={loading} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-bridge px-4 text-sm font-semibold text-white hover:bg-bridge-dark disabled:cursor-wait disabled:opacity-60 sm:col-span-2">
          {loading ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Preparing guidance...</> : <>Get guidance <ArrowRight className="h-4 w-4" aria-hidden /></>}
        </button>
      </form>
      {error && <p role="alert" className="mt-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 px-3 py-2 text-sm text-red-800 dark:text-red-300">{error}</p>}
      {guidance && <GuidanceResult guidance={guidance} />}
    </section>
  );
}

function GuidanceResult({ guidance }: { guidance: CareerGuidance }) {
  return (
    <div className="mt-4 space-y-4 rounded-md border border-line dark:border-slate-800 bg-paper/60 dark:bg-slate-900/60 p-4 text-ink dark:text-slate-200" aria-live="polite">
      <p className="whitespace-pre-line text-sm leading-relaxed">{guidance.summary}</p>
      {guidance.actionSteps.length > 0 && <div><h4 className="text-sm font-semibold text-ink dark:text-slate-100">Next steps</h4><ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">{guidance.actionSteps.map((step, i) => <li key={i}>{step}</li>)}</ol></div>}
      {guidance.interviewQuestions.length > 0 && <div><h4 className="text-sm font-semibold text-ink dark:text-slate-100">Practice questions</h4><ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">{guidance.interviewQuestions.map((question, i) => <li key={i}>{question}</li>)}</ol></div>}
      {guidance.roadmap.length > 0 && <div><h4 className="text-sm font-semibold text-ink dark:text-slate-100">Learning roadmap</h4><ol className="mt-1 space-y-2">{guidance.roadmap.map((item, i) => <li key={`${item.skill}-${i}`} className="text-sm"><span className="font-semibold text-ink dark:text-slate-100">{i + 1}. {item.skill}:</span> {item.reason}{item.steps.length > 0 && <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink-soft dark:text-slate-400">{item.steps.map((step, j) => <li key={j}>{step}</li>)}</ul>}</li>)}</ol></div>}
    </div>
  );
}

function Body({ d }: { d: CareerAssistantData }) {
  const rj = d.recommendedJob;
  return (
    <div className="space-y-3">
      {d.ai.message && <p role="status" className="rounded-md border border-signal px-3 py-2 text-sm text-ink dark:text-slate-100">{d.ai.message}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Stat label="Resume score">
          {d.resume ? <><p className={`text-2xl font-extrabold ${scoreText(d.resume.score)}`}>{d.resume.score}<span className="text-sm font-semibold text-ink-soft dark:text-slate-400"> / 100</span></p>{d.resume.suggestions[0] && <p className="text-xs text-ink-soft dark:text-slate-400">Next: {d.resume.suggestions[0]}</p>}</>
            : <p className="text-sm text-ink-soft dark:text-slate-400">No analysed resume yet. <Link to="/dashboard/resume" className="text-bridge dark:text-teal-400 underline">Upload one</Link></p>}
        </Stat>
        <Stat label="Top career">
          {d.topCareer ? <><p className="text-lg font-bold text-ink dark:text-slate-100">{d.topCareer.label}</p><p className="text-xs text-ink-soft dark:text-slate-400">{Math.round(d.topCareer.confidence * 100)}% confidence{d.topCareer.lowConfidence && " (low: treat as a hint)"}</p></>
            : <p className="text-sm text-ink-soft dark:text-slate-400">Shown once your resume is analysed.</p>}
        </Stat>
        <Stat label="Recommended job">
          {rj ? <><p className="font-bold"><Link to={`/jobs/${rj.job.id}`} className="hover:text-bridge dark:hover:text-teal-400">{rj.job.title}</Link></p><p className="text-xs text-ink-soft dark:text-slate-400">{rj.job.company?.name} · <span className={`font-bold ${scoreText(rj.matchScore)}`}>{rj.matchScore}% match</span></p></>
            : <p className="text-sm text-ink-soft dark:text-slate-400">{d.ai.available ? "No open job to recommend right now." : "Not available right now."}</p>}
        </Stat>
        <Stat label="Missing skills"><Chips items={d.missingSkills} empty={d.ai.available ? "Nothing missing for your best matches." : "Not available right now."} /></Stat>
      </div>
      <div><p className="text-xs font-semibold uppercase tracking-wide text-ink-soft dark:text-slate-400">Recommended skills to learn</p><Chips items={d.recommendedSkills} empty="Nothing to add right now." /></div>
      {d.careerPaths.length > 0 && (
        <div><p className="text-xs font-semibold uppercase tracking-wide text-ink-soft dark:text-slate-400">Career paths your resume points to</p>
          <ul className="mt-1 space-y-1 text-sm">{d.careerPaths.map((c) => <li key={c.label}><Link className="font-medium hover:text-bridge dark:hover:text-teal-400 text-ink dark:text-slate-200" to={`/dashboard/skill-gap?category=${encodeURIComponent(c.label)}`}>{c.label}</Link> <span className="text-ink-soft dark:text-slate-400">· {Math.round(c.probability * 100)}% · {c.openJobs} open job{c.openJobs === 1 ? "" : "s"}</span></li>)}</ul></div>
      )}
      {d.skillGap && <p className="text-xs text-ink-soft dark:text-slate-400">{d.skillGap.summary}</p>}
      <div className="flex flex-wrap gap-3 text-sm"><Link to="/dashboard/skill-gap" className="text-bridge dark:text-teal-400 underline">Full skill gap</Link><Link to="/dashboard/career-roadmap" className="text-bridge dark:text-teal-400 underline">Build a career roadmap</Link><Link to="/dashboard/recommendations" className="text-bridge dark:text-teal-400 underline">All recommendations</Link></div>
    </div>
  );
}

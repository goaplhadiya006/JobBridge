import { AlertTriangle, CheckCircle2, Lightbulb, Plus, Target } from "lucide-react";
import type { ResumeAnalysis } from "@/types";

const BAR_LABELS: [keyof ResumeAnalysis["breakdown"], string][] = [
  ["skills", "Skills"],
  ["experience", "Experience"],
  ["education", "Education"],
  ["projects", "Projects"],
  ["keywords", "Keywords"],
  ["formatting", "Formatting"],
];
const LEVELS: Record<string, string> = { diploma: "Diploma", bachelors: "Bachelor's", masters: "Master's", phd: "PhD" };

const tone = (n: number) => (n >= 75 ? "text-bridge-dark dark:text-teal-300" : n >= 50 ? "text-amber-700 dark:text-amber-400" : "text-red-700 dark:text-red-400");
const barTone = (n: number) => (n >= 75 ? "bg-bridge" : n >= 50 ? "bg-signal" : "bg-red-600");

function ScoreRing({ value }: { value: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-36 w-36 shrink-0" role="img" aria-label={`Resume score ${value} out of 100`}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" className="stroke-paper dark:stroke-slate-800" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value / 100)}
          className={value >= 75 ? "stroke-bridge" : value >= 50 ? "stroke-signal" : "stroke-red-600"}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-4xl font-extrabold ${tone(value)}`}>{value}</span>
        <span className="text-xs font-semibold text-ink-soft dark:text-slate-400">out of 100</span>
      </div>
    </div>
  );
}

function Bullets({ title, items, icon, empty, accent }: { title: string; items: string[]; icon: JSX.Element; empty: string; accent: string }) {
  return (
    <section className="rounded-lg border border-line dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 text-ink dark:text-slate-100">
      <h4 className={`flex items-center gap-2 text-sm font-bold ${accent}`}>{icon}{title}</h4>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-ink-soft dark:text-slate-400">{empty}</p>
      ) : (
        <ul className="mt-2 space-y-2 text-sm text-ink dark:text-slate-200">{items.map((t) => <li key={t} className="leading-snug">{t}</li>)}</ul>
      )}
    </section>
  );
}

interface Props {
  analysis: ResumeAnalysis;
  profileSkills: string[];
  onAddSkills: (names: string[]) => void;
  addingSkills: boolean;
}

export default function ResumeAnalysisPanel({ analysis: a, profileSkills, onAddSkills, addingSkills }: Props) {
  const have = new Set(profileSkills.map((s) => s.toLowerCase()));
  const fresh = a.skills.filter((s) => !have.has(s.name.toLowerCase())).map((s) => s.name);
  const byCategory = a.skills.reduce<Record<string, string[]>>((acc, s) => { (acc[s.category] ??= []).push(s.name); return acc; }, {});
  const edu = a.education.entries[0];

  return (
    <div className="mt-4 space-y-4 border-t border-line dark:border-slate-800 pt-4 text-ink dark:text-slate-100">
      <div className="flex flex-col items-center gap-6 sm:flex-row">
        <ScoreRing value={a.overallScore} />
        <div className="w-full">
          <h3 className="text-base font-bold text-ink dark:text-slate-100">Resume score</h3>
          <ul className="mt-2 space-y-2">
            {BAR_LABELS.map(([key, label]) => (
              <li key={key} className="grid grid-cols-[6rem_1fr_2rem] items-center gap-3 text-sm">
                <span className="text-ink-soft dark:text-slate-400">{label}</span>
                <div className="h-2 overflow-hidden rounded bg-paper dark:bg-slate-800" role="progressbar" aria-label={label} aria-valuenow={a.breakdown[key]} aria-valuemin={0} aria-valuemax={100}>
                  <div className={`h-full ${barTone(a.breakdown[key])}`} style={{ width: `${a.breakdown[key]}%` }} />
                </div>
                <span className="text-right font-semibold text-ink dark:text-slate-100">{a.breakdown[key]}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {a.category && (
        <section className="rounded-lg border border-line dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4" aria-labelledby={`cat-${a._id}`}>
          <h4 id={`cat-${a._id}`} className="flex items-center gap-2 text-sm font-bold text-ink dark:text-slate-100"><Target className="h-4 w-4" aria-hidden /> Resume category</h4>
          <p className="mt-2 text-lg font-extrabold text-ink dark:text-slate-100">
            {a.category.predicted}{" "}
            <span className={`text-sm font-semibold ${a.category.lowConfidence ? "text-amber-700 dark:text-amber-400" : "text-bridge-dark dark:text-teal-300"}`}>{Math.round(a.category.confidence * 100)}% confidence</span>
          </p>
          {a.category.lowConfidence && (
            <p className="mt-1 text-sm text-amber-800 dark:text-amber-300" role="note">
              The model is not sure about this one. Your resume may mix several roles or describe a field outside the categories it knows, so treat this as a hint.
            </p>
          )}
          <ul className="mt-3 space-y-1.5">
            {a.category.top.map((t) => (
              <li key={t.label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_2.5rem] items-center gap-2 text-sm sm:grid-cols-[10rem_1fr_2.5rem] sm:gap-3">
                <span className="truncate text-ink-soft dark:text-slate-400">{t.label}</span>
                <div className="h-2 overflow-hidden rounded bg-paper dark:bg-slate-800" role="progressbar" aria-label={t.label} aria-valuenow={Math.round(t.probability * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full bg-bridge" style={{ width: `${Math.round(t.probability * 100)}%` }} />
                </div>
                <span className="text-right font-semibold text-ink dark:text-slate-100">{Math.round(t.probability * 100)}%</span>
              </li>
            ))}
          </ul>
          {a.category.evidence.length > 0 && (
            <p className="mt-3 text-xs text-ink-soft dark:text-slate-400">Terms in your resume that pointed to this category: {a.category.evidence.join(", ")}.</p>
          )}
        </section>
      )}

      <div className="grid gap-3 md:grid-cols-3">
        <Bullets title="Strengths" items={a.strengths} accent="text-bridge-dark dark:text-teal-300" icon={<CheckCircle2 className="h-4 w-4" aria-hidden />} empty="No standout strengths detected yet." />
        <Bullets title="Weaknesses" items={a.weaknesses} accent="text-amber-700 dark:text-amber-400" icon={<AlertTriangle className="h-4 w-4" aria-hidden />} empty="No major gaps found by the checks." />
        <Bullets title="Suggestions" items={a.suggestions} accent="text-ink dark:text-slate-200" icon={<Lightbulb className="h-4 w-4" aria-hidden />} empty="Nothing to suggest right now." />
      </div>

      <section className="rounded-lg border border-line dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-ink dark:text-slate-100">Skills detected ({a.skills.length})</h4>
          <button className="btn-ghost" disabled={fresh.length === 0 || addingSkills} onClick={() => onAddSkills(fresh)}>
            <Plus className="h-4 w-4" aria-hidden /> {fresh.length === 0 ? "All skills are in your profile" : `Add ${fresh.length} new to my profile`}
          </button>
        </div>
        {a.skills.length === 0 ? <p className="mt-2 text-sm text-ink-soft dark:text-slate-400">No skills from our skill list were found. Add a Skills section that names your tools and technologies.</p> : (
          <dl className="mt-3 space-y-2">
            {Object.entries(byCategory).map(([cat, names]) => (
              <div key={cat} className="flex flex-wrap items-baseline gap-2">
                <dt className="w-36 shrink-0 text-xs font-semibold uppercase tracking-wide text-ink-soft dark:text-slate-400">{cat}</dt>
                <dd className="flex flex-wrap gap-1.5">{names.map((n) => <span key={n} className="rounded bg-bridge-tint dark:bg-teal-950/60 border border-line/40 dark:border-slate-700 px-2 py-0.5 text-xs font-semibold text-bridge-dark dark:text-teal-300">{n}</span>)}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section className="rounded-lg border border-line dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4">
        <h4 className="text-sm font-bold text-ink dark:text-slate-100">What we read from your resume</h4>
        <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          <Row label="Name" value={a.contact.name} />
          <Row label="Email" value={a.contact.email} />
          <Row label="Phone" value={a.contact.phone} />
          <Row label="Education" value={edu ? `${edu.degree}${edu.field ? ` in ${edu.field}` : ""}${edu.year ? ` (${edu.year})` : ""}` : undefined} hint={a.education.highestLevel ? LEVELS[a.education.highestLevel] : undefined} />
          <Row label="Dated experience" value={a.experience.entries.length ? `${a.experience.totalYears} years in ${a.experience.entries.length} role${a.experience.entries.length === 1 ? "" : "s"}` : undefined} />
          <Row label="Projects" value={a.projects.length ? a.projects.map((p) => p.title).join(", ") : undefined} />
          <Row label="Certifications" value={a.certifications.length ? `${a.certifications.length} found` : undefined} />
          <Row label="Quantified results" value={String(a.keywords.metricsCount)} />
        </dl>
        <p className="mt-3 text-xs text-ink-soft dark:text-slate-400">
          Anything shown as "not found" may simply be laid out in a way our reader can't parse, such as multi-column designs.
          The score is a transparent rule-based checklist (analyzer {a.analyzerVersion}), not a prediction of hiring outcomes.
          Analysed {new Date(a.analyzedAt).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}.
        </p>
      </section>
    </div>
  );
}

function Row({ label, value, hint }: { label: string; value?: string; hint?: string }) {
  return (
    <div className="flex gap-2">
      <dt className="w-32 shrink-0 text-ink-soft dark:text-slate-400">{label}</dt>
      <dd className={value ? "min-w-0 break-words font-medium text-ink dark:text-slate-200" : "text-ink-soft dark:text-slate-400"}>{value ?? "not found"}{value && hint ? ` · ${hint}` : ""}</dd>
    </div>
  );
}

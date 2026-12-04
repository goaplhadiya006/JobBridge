import { CheckCircle2, XCircle } from "lucide-react";
import type { MatchComponentName, MissingSkill } from "@/types";
import { COMPONENT_LABELS, COMPONENT_ORDER, scoreBar, scoreStroke, scoreText } from "@/utils/match";

/** Shape shared by a live match (job page) and a stored one (application), so one view renders both. */
export interface MatchViewData {
  matchScore: number;
  verdict: string;
  matchingSkills: string[];
  missingSkillDetails: MissingSkill[];
  experienceMatch?: string | null;
  educationMatch?: string | null;
  explanations: string[];
  components: Record<MatchComponentName, { score?: number | null; effectiveWeight: number; label?: string | null }>;
}

export function MatchRing({ value, size = "h-28 w-28" }: { value: number; size?: string }) {
  const r = 52, c = 2 * Math.PI * r;
  return (
    <div className={`relative shrink-0 ${size}`} role="img" aria-label={`Resume to job match score: ${value} out of 100`}>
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
          className={scoreStroke(value)}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className={`text-3xl font-extrabold ${scoreText(value)}`}>{value}%</span>
      </div>
    </div>
  );
}

export default function MatchView({ data }: { data: MatchViewData }) {
  const used = COMPONENT_ORDER.filter((k) => data.components[k].score != null);
  return (
    <div className="grid gap-4 md:grid-cols-2 text-ink dark:text-slate-100">
      <div className="flex items-center gap-4 md:col-span-2">
        <MatchRing value={data.matchScore} />
        <div>
          <p className={`text-lg font-extrabold ${scoreText(data.matchScore)}`}>{data.verdict}</p>
          <dl className="mt-1 space-y-0.5 text-sm">
            {data.experienceMatch && (
              <div className="flex gap-2">
                <dt className="text-ink-soft dark:text-slate-400">Experience:</dt>
                <dd className="font-semibold text-ink dark:text-slate-100">{data.experienceMatch}</dd>
              </div>
            )}
            {data.educationMatch && (
              <div className="flex gap-2">
                <dt className="text-ink-soft dark:text-slate-400">Education:</dt>
                <dd className="font-semibold text-ink dark:text-slate-100">{data.educationMatch}</dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      <section aria-label="Matching skills">
        <h3 className="text-sm font-bold text-ink dark:text-slate-100">Matched skills</h3>
        {data.matchingSkills.length === 0 ? (
          <p className="mt-1 text-sm text-ink-soft dark:text-slate-400">None of this job's skills were found in your profile or resume.</p>
        ) : (
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {data.matchingSkills.map((s) => (
              <li key={s} className="flex items-center gap-1 rounded bg-bridge-tint dark:bg-teal-950/60 border border-line/40 dark:border-slate-700/60 px-2 py-0.5 text-xs font-semibold text-bridge-dark dark:text-teal-300">
                <CheckCircle2 className="h-3 w-3" aria-hidden />
                {s}
              </li>
            ))}
          </ul>
        )}
      </section>
      {data.missingSkillDetails.length > 0 && (
        <section aria-label="Missing skills">
          <h3 className="text-sm font-bold text-ink dark:text-slate-100">Skills not found in the resume analysis</h3>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {data.missingSkillDetails.map((s) => (
              <li
                key={s.name}
                title={s.priority === "high" ? "Listed by the recruiter" : "Mentioned in the job description"}
                className={`flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-semibold ${
                  s.priority === "high"
                    ? "bg-red-50 dark:bg-red-950/60 text-red-800 dark:text-red-300 border-red-200/50 dark:border-red-900/50"
                    : "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200/50 dark:border-amber-900/50"
                }`}
              >
                <XCircle className="h-3 w-3" aria-hidden />
                {s.name}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-ink-soft dark:text-slate-400">Red: listed as required. Amber: only mentioned in the description.</p>
        </section>
      )}

      <details className="rounded-md border border-line dark:border-slate-800 bg-paper/50 dark:bg-slate-900/60 px-3 py-2 text-sm md:col-span-2">
        <summary className="cursor-pointer font-semibold text-ink dark:text-slate-200">How this score was calculated</summary>
        <ul className="mt-2 space-y-2">
          {used.map((k) => {
            const c = data.components[k];
            const score = Math.round(c.score as number);
            return (
              <li key={k} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                <span>
                  {COMPONENT_LABELS[k]}{" "}
                  <span className="text-xs text-ink-soft dark:text-slate-400">({Math.round(c.effectiveWeight * 100)}% of the score)</span>
                </span>
                <span className="font-semibold text-ink dark:text-slate-100">{score}{c.label ? ` · ${c.label}` : ""}</span>
                <div className="col-span-2 h-1.5 overflow-hidden rounded bg-paper dark:bg-slate-800" role="progressbar" aria-label={COMPONENT_LABELS[k]} aria-valuenow={score} aria-valuemin={0} aria-valuemax={100}>
                  <div className={`h-full ${scoreBar(score)}`} style={{ width: `${score}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
        {data.explanations.length > 0 && (
          <ul className="mt-3 list-disc space-y-1 pl-5 text-ink-soft dark:text-slate-400">
            {data.explanations.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-ink-soft dark:text-slate-400">
          Parts without enough data (for example education when none is on file) are left out instead of counted against you. This score summarizes overlap with the listed job criteria; it is not a hiring probability or a prediction of a hiring decision.
        </p>
      </details>
    </div>
  );
}

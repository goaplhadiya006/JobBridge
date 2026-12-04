import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Sparkles } from "lucide-react";
import MatchView from "@/components/MatchView";
import { errorMessage } from "@/services/api";
import { createResumeJobMatchRequest, getResumeJobMatchRequest, type SavedResumeJobMatch } from "@/services/jobService";
import { analyzeResumeRequest, myResumesRequest } from "@/services/resumeService";
import type { Resume } from "@/types";

/** Private, saved resume-to-job match card. */
export default function MatchPanel({ jobId, resumeId, onResumeChange }: {
  jobId: string;
  resumeId?: string;
  onResumeChange?: (id: string) => void;
}) {
  const [result, setResult] = useState<SavedResumeJobMatch | null>(null);
  const [resumes, setResumes] = useState<Resume[] | null>(null);
  const [localResumeId, setLocalResumeId] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [step, setStep] = useState<"analyzing" | "matching" | "">("");
  const [error, setError] = useState("");
  const selectedId = resumeId || localResumeId;

  useEffect(() => {
    let active = true;
    if (resumeId) {
      setLocalResumeId(resumeId);
      setResumes(null);
      return () => { active = false; };
    }
    myResumesRequest().then(({ resumes: available }) => {
      if (!active) return;
      setResumes(available);
      const chosen = available.find((resume) => resume.isPrimary)?._id ?? available[0]?._id ?? "";
      setLocalResumeId(chosen);
      if (chosen) onResumeChange?.(chosen);
    }).catch((cause: unknown) => {
      if (active) setError(errorMessage(cause));
    });
    return () => { active = false; };
  }, [resumeId, onResumeChange]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getResumeJobMatchRequest(jobId, selectedId || undefined).then((saved) => {
      if (active) setResult(saved);
    }).catch((cause: unknown) => {
      if (active) setError(errorMessage(cause));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [jobId, selectedId]);

  async function matchResume() {
    if (!selectedId || working) return;
    setWorking(true);
    setError("");
    try {
      setStep("analyzing");
      await analyzeResumeRequest(selectedId);
      setStep("matching");
      const saved = await createResumeJobMatchRequest(jobId, selectedId);
      setResult(saved);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setWorking(false);
      setStep("");
    }
  }

  return (
    <section aria-labelledby="match-h" className="job-match-panel rounded-lg border border-line dark:border-slate-800 bg-white dark:bg-slate-900/90 p-5 md:p-6 text-ink dark:text-slate-100">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 id="match-h" className="flex items-center gap-2 text-lg font-bold text-ink dark:text-slate-100"><Sparkles className="h-5 w-5 text-bridge dark:text-teal-400" aria-hidden /> Match my resume</h2>
        <button type="button" className="btn-primary w-full sm:w-auto sm:min-w-48" disabled={!selectedId || working || loading} onClick={matchResume}>
          {working ? <span className="inline-flex items-center justify-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{step === "analyzing" ? "Analyzing resume…" : "Matching with this job…"}</span> : result ? "Refresh match" : "Match my resume"}
        </button>
      </div>
      {!resumeId && resumes && resumes.length > 0 && <div className="mt-3">
        <label htmlFor="match-resume" className="mb-1 block text-sm font-semibold text-ink dark:text-slate-200">Resume to match</label>
        <select id="match-resume" className="input w-full" value={localResumeId} onChange={(event) => {
          setLocalResumeId(event.target.value);
          onResumeChange?.(event.target.value);
        }}>
          {resumes.map((resume) => <option key={resume._id} value={resume._id}>{resume.originalName}{resume.isPrimary ? " (primary)" : ""}</option>)}
        </select>
      </div>}
      <div className="mt-4">
        {loading && <p role="status" className="flex items-center gap-2 text-sm text-ink-soft dark:text-slate-400"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading saved match…</p>}
        {!loading && !selectedId && <p className="text-sm text-ink-soft dark:text-slate-400">Choose or upload a resume before matching. <Link to="/dashboard/resume" className="text-bridge dark:text-teal-400 underline">Manage resumes</Link></p>}
        {!loading && selectedId && !result && <p className="text-sm text-ink-soft dark:text-slate-400">Analyze your resume and compare its skills, experience, and education with this job’s requirements.</p>}
        {result && <>
          {result.stale && <p role="status" className="mb-3 rounded border border-amber-300 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 p-2 text-sm text-amber-900 dark:text-amber-300">Your resume, profile, or this job has changed since this match. Refresh it to see current results.</p>}
          <MatchView data={result.match} />
          {result.match.missingSkillDetails.length > 0 && <div className="mt-3"><p className="text-sm font-semibold text-ink dark:text-slate-100">Suggested next steps</p><ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink-soft dark:text-slate-400">{result.match.missingSkillDetails.slice(0, 5).map((skill) => <li key={skill.name}>Add evidence of {skill.name} to your resume if you have it, or prioritize learning it ({skill.priority === "high" ? "listed as required" : "mentioned in the description"}).</li>)}</ul><Link to={`/dashboard/skill-gap?jobId=${jobId}`} className="mt-2 inline-block text-sm text-bridge dark:text-teal-400 underline">Explore learning recommendations</Link></div>}
          {result.basis.notes.length > 0 && <ul className="mt-3 space-y-1 text-xs text-ink-soft dark:text-slate-400">{result.basis.notes.map((note) => <li key={note}>{note}</li>)}</ul>}
          <p className="mt-2 text-xs text-ink-soft dark:text-slate-400">Based on {result.basis.resume?.name ?? "your selected resume"} analysis and your profile details, compared with this job’s criteria. This score is not a hiring probability.</p>
        </>}
        {error && <p role="alert" className="mt-2 text-sm text-red-800 dark:text-red-400">{error}</p>}
      </div>
    </section>
  );
}

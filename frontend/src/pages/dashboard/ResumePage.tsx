import { DragEvent, useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, ExternalLink, FileText, Loader2, LockKeyhole, Sparkles, Star, Trash2, UploadCloud } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import ResumeAnalysisPanel from "@/components/ResumeAnalysisPanel";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { errorMessage } from "@/services/api";
import { updateProfileRequest } from "@/services/authService";
import { analyzeResumeRequest, deleteResumeRequest, getAnalysisRequest, myResumesRequest, openResumeRequest, setPrimaryResumeRequest, uploadResumeRequest } from "@/services/resumeService";
import type { AnalysisSummary, Resume, ResumeAnalysis } from "@/types";
import { MAX_RESUME_MB, formatBytes, validateResumeFile } from "@/utils/resume";

export default function ResumePage() {
  const toast = useToast();
  const { user, setUser } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [limit, setLimit] = useState(5);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<number | null>(null); // null = not uploading
  const [dragging, setDragging] = useState(false);
  const [toDelete, setToDelete] = useState<Resume | null>(null);
  const [busyId, setBusyId] = useState("");
  const [summaries, setSummaries] = useState<Record<string, AnalysisSummary>>({});
  const [analyses, setAnalyses] = useState<Record<string, ResumeAnalysis>>({}); // full results, fetched when a card is opened
  const [openId, setOpenId] = useState("");
  const [analyzingId, setAnalyzingId] = useState("");
  const [addingSkills, setAddingSkills] = useState(false);

  const load = useCallback(async () => {
    setState("loading");
    try { const d = await myResumesRequest(); setResumes(d.resumes); setLimit(d.limit); setSummaries(d.analysisByResume ?? {}); setState("ready"); }
    catch (e) { setError(errorMessage(e)); setState("error"); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const full = resumes.length >= limit;
  const uploading = progress !== null;

  async function upload(file?: File) {
    if (!file || uploading) return;
    const problem = validateResumeFile(file);
    if (problem) { toast.error(problem); return; }
    setProgress(0);
    try {
      const created = await uploadResumeRequest(file, setProgress);
      await load();
      if (created.hasText) {
        toast.success("Resume uploaded. Analysing it now…");
        await runAnalysis(created._id, true);
      } else toast.success("Resume uploaded, but it has little readable text");
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setProgress(null); if (input.current) input.current.value = ""; }
  }

  /** Calls the AI analysis. A failure never affects the upload: the resume is saved either way and the card offers a retry. */
  async function runAnalysis(id: string, afterUpload = false) {
    setAnalyzingId(id);
    try {
      const a = await analyzeResumeRequest(id);
      setAnalyses((m) => ({ ...m, [id]: a }));
      setSummaries((m) => ({ ...m, [id]: { overallScore: a.overallScore, analyzedAt: a.analyzedAt } }));
      setOpenId(id);
      toast.success(`Analysis ready: ${a.overallScore}/100`);
    } catch (e) {
      toast.error(afterUpload ? `Your resume is saved. ${errorMessage(e)} You can retry from the resume card.` : errorMessage(e));
    } finally { setAnalyzingId(""); }
  }

  async function toggleAnalysis(r: Resume) {
    if (openId === r._id) { setOpenId(""); return; }
    if (!analyses[r._id]) {
      setBusyId(r._id);
      try {
        const a = await getAnalysisRequest(r._id);
        if (a) setAnalyses((m) => ({ ...m, [r._id]: a }));
      } catch (e) { toast.error(errorMessage(e)); return; } finally { setBusyId(""); }
    }
    setOpenId(r._id);
  }

  async function addSkillsToProfile(names: string[]) {
    if (!user || names.length === 0) return;
    setAddingSkills(true);
    try {
      const merged = [...user.skills, ...names.filter((n) => !user.skills.some((s) => s.toLowerCase() === n.toLowerCase()))].slice(0, 60); // the profile allows up to 60
      setUser(await updateProfileRequest({ skills: merged }));
      toast.success(merged.length < user.skills.length + names.length ? "Added skills up to the 60-skill profile limit" : `Added ${names.length} skill${names.length === 1 ? "" : "s"} to your profile`);
    } catch (e) { toast.error(errorMessage(e)); } finally { setAddingSkills(false); }
  }

  function onDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault(); setDragging(false);
    if (!full) upload(e.dataTransfer.files[0]);
  }

  async function makePrimary(r: Resume) {
    setBusyId(r._id);
    try { await setPrimaryResumeRequest(r._id); await load(); toast.success("Primary resume updated"); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusyId(""); }
  }
  async function view(r: Resume) {
    setBusyId(r._id);
    try { await openResumeRequest(r._id); } catch (e) { toast.error(errorMessage(e)); } finally { setBusyId(""); }
  }
  async function confirmDelete() {
    if (!toDelete) return;
    setBusyId(toDelete._id);
    try { await deleteResumeRequest(toDelete._id); toast.success("Resume deleted"); setToDelete(null); await load(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusyId(""); }
  }

  return (
    <div className="candidate-resume space-y-5 sm:space-y-6">
      <header className="resume-heading flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-white/90 bg-gradient-to-br from-white via-[#F5FBFB] to-bridge-tint/70 p-5 shadow-sm sm:p-6">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.18em] text-bridge"><FileText className="h-3.5 w-3.5" aria-hidden /> Document center</p>
          <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">Your resumes</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-soft">Keep your application documents organised. Your primary resume is attached by default when you apply; recruiters can access it only for jobs you apply to.</p>
        </div>
        <div className="flex shrink-0 gap-2" role="group" aria-label="Resume summary">
          <div className="min-w-20 rounded-xl border border-white bg-white/80 px-3 py-2 shadow-sm"><span className="block text-[10px] font-bold uppercase tracking-wide text-ink-soft">Saved</span><span className="mt-0.5 text-xl font-extrabold text-ink">{resumes.length}<span className="text-sm font-semibold text-ink-soft"> / {limit}</span></span></div>
          <div className="min-w-20 rounded-xl border border-white bg-white/80 px-3 py-2 shadow-sm"><span className="block text-[10px] font-bold uppercase tracking-wide text-ink-soft">Analysed</span><span className="mt-0.5 block text-xl font-extrabold text-bridge-dark">{Object.keys(summaries).length}</span></div>
        </div>
      </header>
      <p className="flex items-start gap-2 rounded-xl border border-bridge/10 bg-bridge-tint/35 px-3 py-2.5 text-xs leading-5 text-ink-soft"><LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-bridge" aria-hidden />Resume files stay private. Analysis provides a score, detected skills and suggestions; resume text is not stored.</p>

      <label
        htmlFor="resume-file"
        onDragOver={(e) => { e.preventDefault(); if (!full) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`resume-upload relative flex cursor-pointer items-center gap-4 rounded-2xl border border-dashed p-4 text-left transition sm:p-5 ${dragging ? "is-dragging" : ""} ${full || uploading ? "cursor-not-allowed opacity-60" : "hover:border-bridge/50"}`}
      >
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-bridge-tint/70 text-bridge"><UploadCloud className="h-6 w-6" aria-hidden /></span>
        <span className="min-w-0 flex-1"><span className="block font-bold text-ink">{uploading ? "Uploading..." : full ? "Resume limit reached" : "Upload a resume"}</span><span className="mt-0.5 block text-xs leading-5 text-ink-soft">{full ? "Delete a resume before uploading another." : `PDF only - up to ${MAX_RESUME_MB} MB and 15 pages - text-based PDF recommended`}</span></span>
        <span className="hidden shrink-0 rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold text-ink sm:inline-flex">{full ? "Limit reached" : "Choose PDF"}</span>
        <input id="resume-file" ref={input} type="file" accept="application/pdf,.pdf" className="sr-only" disabled={full || uploading} onChange={(e) => upload(e.target.files?.[0])} />
        {uploading && (
          <div className="absolute bottom-1 left-4 right-4 h-1.5 overflow-hidden rounded bg-paper" role="progressbar" aria-valuenow={progress ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label="Upload progress">
            <div className="h-full bg-bridge transition-all" style={{ width: `${progress}%` }} />
          </div>
        )}
      </label>

      {state === "loading" && <div className="h-24 animate-pulse rounded-lg bg-white" aria-label="Loading resumes" />}
      {state === "error" && <ErrorState message={error} onRetry={load} />}
      {state === "ready" && resumes.length === 0 && <EmptyState title="No resume yet">Upload one to apply with it and get an AI score, detected skills and tips.</EmptyState>}
      {state === "ready" && resumes.length > 0 && (
        <ul className="space-y-3">
          {resumes.map((r) => (
            <li key={r._id} className="resume-card rounded-xl border border-line bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-bridge-tint/60 text-bridge"><FileText className="h-5 w-5" aria-hidden /></span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      <span className="break-all">{r.originalName}</span>
                      {r.isPrimary && <span className="rounded-full bg-bridge-tint px-2.5 py-1 text-[11px] font-bold text-bridge-dark">Primary</span>}
                    </p>
                    <p className="text-xs text-ink-soft">
                      Uploaded {new Date(r.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} · {formatBytes(r.sizeBytes)} · {r.pageCount} {r.pageCount === 1 ? "page" : "pages"} · {r.wordCount.toLocaleString("en-IN")} words
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {r.hasText && (
                    <button className="btn-primary" onClick={() => runAnalysis(r._id)} disabled={Boolean(analyzingId) || busyId === r._id}>
                      {analyzingId === r._id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}
                      {analyzingId === r._id ? "Analysing…" : summaries[r._id] ? "Re-analyse" : "Analyse with AI"}
                    </button>
                  )}
                  <button className="btn-ghost" onClick={() => view(r)} disabled={busyId === r._id}><ExternalLink className="h-4 w-4" aria-hidden /> View</button>
                  {!r.isPrimary && <button className="btn-ghost" onClick={() => makePrimary(r)} disabled={busyId === r._id}><Star className="h-4 w-4" aria-hidden /> Make primary</button>}
                  <button className="btn-ghost text-red-700" onClick={() => setToDelete(r)} disabled={busyId === r._id} aria-label={`Delete ${r.originalName}`}><Trash2 className="h-4 w-4" aria-hidden /> Delete</button>
                </div>
              </div>
              {summaries[r._id] && (
                <button className="mt-3 flex w-full items-center justify-between rounded-md bg-bridge-tint px-3 py-2 text-left text-sm font-semibold text-bridge-dark"
                  aria-expanded={openId === r._id} onClick={() => toggleAnalysis(r)} disabled={busyId === r._id}>
                  <span>AI score: {summaries[r._id].overallScore}/100 · analysed {new Date(summaries[r._id].analyzedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                  {openId === r._id ? <ChevronUp className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
                </button>
              )}
              {openId === r._id && analyses[r._id] && (
                <ResumeAnalysisPanel analysis={analyses[r._id]} profileSkills={user?.skills ?? []} onAddSkills={addSkillsToProfile} addingSkills={addingSkills} />
              )}
              {!r.hasText && (
                <p role="alert" className="mt-3 flex items-start gap-2 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  Very little selectable text was found. This looks like a scanned or image-only PDF, which AI analysis can't read. Export a text-based PDF from your editor instead.
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog open={Boolean(toDelete)} title="Delete this resume?" confirmLabel="Delete" busy={Boolean(toDelete && busyId === toDelete._id)}
        message={`"${toDelete?.originalName ?? ""}" will be permanently removed. Applications you already sent stay valid, but recruiters will no longer be able to open this file.`}
        onConfirm={confirmDelete} onCancel={() => setToDelete(null)} />
    </div>
  );
}

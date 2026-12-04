import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, Check, Circle, Clock3, Pause, Play, Plus, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { errorMessage } from "@/services/api";
import {
  createCareerRoadmapRequest, deleteCareerRoadmapRequest, listCareerRoadmapsRequest,
  recalculateCareerRoadmapRequest, updateCareerRoadmapRequest,
} from "@/services/careerRoadmapService";
import type { CareerRoadmap, Job } from "@/types";
import { searchJobsRequest } from "@/services/jobService";
import { JOB_CATEGORIES } from "@/utils/format";

type TargetKind = "role" | "job";

export default function CareerRoadmapPage() {
  const [roadmaps, setRoadmaps] = useState<CareerRoadmap[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [targetKind, setTargetKind] = useState<TargetKind>("role");
  const [roleTitle, setRoleTitle] = useState<string>(JOB_CATEGORIES[0]);
  const [jobId, setJobId] = useState("");
  const [hoursPerWeek, setHoursPerWeek] = useState(5);
  const [titleDraft, setTitleDraft] = useState("");
  const [hoursDraft, setHoursDraft] = useState(5);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [deleteOpen, setDeleteOpen] = useState(false);

  const current = useMemo(() => roadmaps.find((item) => item._id === selectedId) ?? null, [roadmaps, selectedId]);
  const load = useCallback(async () => {
    setState("loading"); setError("");
    try {
      const items = await listCareerRoadmapsRequest();
      const jobResult = await searchJobsRequest({ page: "1", limit: "50", sort: "newest" }).catch(() => ({ jobs: [], pagination: { page: 1, limit: 50, total: 0, pages: 0 } }));
      setRoadmaps(items); setJobs(jobResult.jobs);
      setSelectedId((selected) => items.some((item) => item._id === selected) ? selected : items[0]?._id ?? "");
      setState("ready");
    } catch (e) { setError(errorMessage(e)); setState("error"); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (current) { setTitleDraft(current.title); setHoursDraft(current.hoursPerWeek); setNotesDraft(Object.fromEntries(current.milestones.map((item) => [item._id, item.notes ?? ""]))); }
  }, [current]);

  function replace(next: CareerRoadmap) {
    setRoadmaps((items) => items.map((item) => item._id === next._id ? next : item));
  }
  async function createRoadmap(event: FormEvent) {
    event.preventDefault(); setBusy(true); setActionError("");
    try {
      const target = targetKind === "job" ? { kind: "job" as const, jobId } : { kind: "role" as const, roleTitle };
      const item = await createCareerRoadmapRequest(target, hoursPerWeek);
      setRoadmaps((items) => [item, ...items]); setSelectedId(item._id); setCreating(false);
    } catch (e) { setActionError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  async function update(input: Parameters<typeof updateCareerRoadmapRequest>[1]) {
    if (!current) return;
    setBusy(true); setActionError("");
    try { replace(await updateCareerRoadmapRequest(current._id, input)); }
    catch (e) { setActionError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  async function recalculate() {
    if (!current) return;
    setBusy(true); setActionError("");
    try { replace(await recalculateCareerRoadmapRequest(current._id)); }
    catch (e) { setActionError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  async function removeRoadmap() {
    if (!current) return;
    setBusy(true); setActionError("");
    try {
      await deleteCareerRoadmapRequest(current._id);
      const rest = roadmaps.filter((item) => item._id !== current._id);
      setRoadmaps(rest); setSelectedId(rest[0]?._id ?? ""); setDeleteOpen(false);
    } catch (e) { setActionError(errorMessage(e)); }
    finally { setBusy(false); }
  }

  if (state === "loading") return <div className="space-y-3" role="status" aria-label="Loading career roadmaps"><div className="h-24 animate-pulse rounded-xl bg-white" /><div className="h-72 animate-pulse rounded-xl bg-white" /></div>;
  if (state === "error") return <ErrorState message={error} onRetry={() => void load()} />;

  return <div className="candidate-tool candidate-tool--roadmap space-y-5">
    <header className="candidate-tool__heading roadmap-heading flex flex-wrap items-end justify-between gap-3">
      <div><p className="flex items-center gap-2 text-sm font-semibold text-bridge"><Sparkles size={16} aria-hidden /> Personalized planning</p><h1 className="mt-1 text-2xl font-extrabold">Career roadmap</h1><p className="mt-1 max-w-2xl text-sm text-ink-soft">Turn your target role’s skill gaps into weekly milestones, practical projects, and progress you can track.</p></div>
      <button type="button" className="btn-primary inline-flex items-center gap-2" onClick={() => { setCreating((value) => !value); setActionError(""); }}><Plus size={16} aria-hidden />{creating ? "Close setup" : "Create roadmap"}</button>
    </header>

    {creating && <form onSubmit={(event) => void createRoadmap(event)} className="roadmap-create rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5">
      <h2 className="text-lg font-bold">Choose your career goal</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold">Goal type<select className="input mt-1" value={targetKind} onChange={(event) => setTargetKind(event.target.value as TargetKind)}><option value="role">Target role</option><option value="job">Specific job</option></select></label>
        {targetKind === "role" ? <label className="text-sm font-semibold">Target role<select className="input mt-1" value={roleTitle} onChange={(event) => setRoleTitle(event.target.value)}>{JOB_CATEGORIES.filter((item) => item !== "Other").map((item) => <option key={item}>{item}</option>)}</select></label>
          : <label className="text-sm font-semibold">Target job<select className="input mt-1" required value={jobId} onChange={(event) => setJobId(event.target.value)}><option value="">Choose a current job</option>{jobs.map((job) => <option key={job._id} value={job._id}>{job.title} · {job.company?.name ?? "Company"}</option>)}</select></label>}
        <label className="text-sm font-semibold">Weekly learning time<select className="input mt-1" value={hoursPerWeek} onChange={(event) => setHoursPerWeek(Number(event.target.value))}>{[2, 3, 5, 7, 10, 14, 20].map((hours) => <option key={hours} value={hours}>{hours} hours per week</option>)}</select><span className="mt-1 block text-xs font-normal text-ink-soft">This is your planning target, not a promise about how long mastery takes.</span></label>
      </div>
      {actionError && <p role="alert" className="mt-3 text-sm text-red-700">{actionError}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2"><button className="btn-primary" disabled={busy || (targetKind === "job" && !jobId)}>{busy ? "Building your roadmap…" : "Build my roadmap"}</button><p className="text-xs text-ink-soft">Uses the existing Skill Gap analysis. If Career Assistant is unavailable, a guided plan is still created.</p></div>
    </form>}

    {roadmaps.length === 0 && !creating && <EmptyState title="Your roadmap starts with a goal">Choose a target role or one of your preferred jobs to turn its skill gaps into weekly steps.<div><button type="button" className="btn-primary mt-4" onClick={() => setCreating(true)}>Create your first roadmap</button></div></EmptyState>}

    {roadmaps.length > 0 && <div className="grid gap-5 lg:grid-cols-[250px_minmax(0,1fr)]">
      <aside className="roadmap-list space-y-3">
        <h2 className="font-bold">Your roadmaps</h2>
        <div className="roadmap-list-items">
        {roadmaps.map((item) => <button key={item._id} type="button" onClick={() => setSelectedId(item._id)} aria-current={item._id === selectedId ? "true" : undefined} className={`w-full rounded-xl border p-3 text-left transition ${item._id === selectedId ? "border-bridge bg-bridge-tint/60" : "border-line bg-white hover:border-bridge/50"}`}><span className="block font-semibold">{item.target.title}</span><span className="mt-1 block text-xs capitalize text-ink-soft">{item.status} · {item.progress.completed}/{item.progress.total} weeks</span><span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-paper"><span className="block h-full rounded-full bg-bridge" style={{ width: `${item.progress.percent}%` }} /></span></button>)}
        </div>
      </aside>

      {current && <main className="min-w-0 space-y-4">
        <section className="roadmap-overview rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><p className="text-xs font-bold uppercase tracking-wide text-bridge">{current.target.kind === "job" ? "Target job" : "Target role"}</p><div className="mt-1 flex flex-wrap items-center gap-2"><input aria-label="Roadmap title" className="min-w-[14rem] flex-1 rounded-md border border-line px-2 py-1 text-xl font-extrabold" value={titleDraft} maxLength={150} onChange={(event) => setTitleDraft(event.target.value)} /><button type="button" className="btn-ghost py-1" disabled={busy || titleDraft.trim() === current.title || titleDraft.trim().length < 2} onClick={() => void update({ title: titleDraft.trim() })}>Save title</button></div><p className="mt-1 text-sm text-ink-soft">{current.source.summary}</p></div><span className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${current.status === "active" ? "bg-bridge-tint text-bridge-dark" : current.status === "paused" ? "bg-amber-50 text-amber-800" : "bg-green-50 text-green-800"}`}>{current.status}</span></div>
          <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end"><div><div className="flex items-center justify-between text-sm"><span className="font-semibold">Progress</span><span>{current.progress.completed} of {current.progress.total} milestones · {current.progress.percent}%</span></div><div className="mt-2 h-3 overflow-hidden rounded-full bg-paper" role="progressbar" aria-label="Career roadmap progress" aria-valuenow={current.progress.percent} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-bridge transition-all" style={{ width: `${current.progress.percent}%` }} /></div></div><div className="flex flex-wrap gap-2"><button type="button" className="btn-ghost inline-flex items-center gap-1" disabled={busy || current.status === "completed"} onClick={() => void update({ status: current.status === "paused" ? "active" : "paused" })}>{current.status === "paused" ? <Play size={15} aria-hidden /> : <Pause size={15} aria-hidden />}{current.status === "paused" ? "Resume" : "Pause"}</button><button type="button" className="btn-ghost inline-flex items-center gap-1" disabled={busy} onClick={() => void recalculate()}><RefreshCw size={15} aria-hidden />Recalculate</button><button type="button" className="btn-ghost inline-flex items-center gap-1 text-red-700" onClick={() => setDeleteOpen(true)}><Trash2 size={15} aria-hidden />Delete</button></div></div>
          <div className="mt-4 flex flex-wrap items-center gap-2"><label className="text-sm font-medium">Weekly plan target <select className="input ml-2 w-auto" value={hoursDraft} onChange={(event) => setHoursDraft(Number(event.target.value))}>{[2, 3, 5, 7, 10, 14, 20].map((hours) => <option key={hours} value={hours}>{hours} h/week</option>)}</select></label><button type="button" className="text-sm font-semibold text-bridge underline" disabled={busy || hoursDraft === current.hoursPerWeek} onClick={() => void update({ hoursPerWeek: hoursDraft })}>Apply target</button></div>
          {current.source.matchedSkills.length > 0 && <details className="roadmap-extra"><summary>Skills you already have for this goal ({current.source.matchedSkills.length})</summary><ul className="mt-2 flex flex-wrap gap-1.5">{current.source.matchedSkills.map((skill) => <li key={skill} className="rounded-full bg-bridge-tint px-2.5 py-1 text-xs font-semibold text-bridge-dark">{skill}</li>)}</ul></details>}
        </section>

        <section className="roadmap-milestones rounded-xl border border-line bg-white p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-bold">Weekly milestones</h2><p className="text-sm text-ink-soft">One focused skill at a time, prioritized from your target’s Skill Gap results.</p></div><span className="inline-flex items-center gap-1 text-xs text-ink-soft"><Clock3 size={14} aria-hidden />{current.hoursPerWeek} planned hours each week</span></div>
          <ol className="mt-4 space-y-3">{current.milestones.map((milestone) => <li key={milestone._id} className={`roadmap-milestone rounded-xl border p-4 ${milestone.status === "completed" ? "is-completed border-green-200 bg-green-50/40" : "is-pending border-line bg-white"}`}><div className="flex flex-wrap items-start justify-between gap-3"><div className="flex min-w-0 gap-3"><span className="mt-0.5 text-bridge" aria-hidden>{milestone.status === "completed" ? <Check size={19} /> : <Circle size={19} />}</span><div className="min-w-0"><p className="text-xs font-bold uppercase tracking-wide text-bridge">Week {milestone.week} · {milestone.effortHours} hour{milestone.effortHours === 1 ? "" : "s"} planning target</p><h3 className="mt-1 font-bold">{milestone.title}</h3><p className="text-xs text-ink-soft">{current.source.missingSkills.find((item) => item.name === milestone.skill)?.priority ?? "portfolio"} priority · {current.source.missingSkills.find((item) => item.name === milestone.skill)?.category ?? "Career project"}</p></div></div><button type="button" className={milestone.status === "completed" ? "btn-ghost" : "btn-primary"} disabled={busy || current.status === "paused"} onClick={() => void update({ milestoneId: milestone._id, completed: milestone.status !== "completed" })}>{milestone.status === "completed" ? "Mark incomplete" : "Mark complete"}</button></div>
              <details className="roadmap-milestone-details"><summary>View tasks, prerequisites and notes</summary>
                {milestone.prerequisites.length > 0 && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900"><strong>Learn first:</strong> {milestone.prerequisites.join(", ")}</p>}
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-soft">{milestone.tasks.map((task, index) => <li key={`${milestone._id}-${index}`}>{task}</li>)}</ul>
                <label className="mt-3 block text-sm font-semibold">Private notes<textarea className="input mt-1 min-h-20" maxLength={1000} placeholder="Add your own reminders or learning notes" value={notesDraft[milestone._id] ?? ""} onChange={(event) => setNotesDraft((items) => ({ ...items, [milestone._id]: event.target.value }))} /></label><button type="button" className="mt-2 text-sm font-semibold text-bridge underline" disabled={busy || notesDraft[milestone._id] === milestone.notes} onClick={() => void update({ milestoneId: milestone._id, notes: notesDraft[milestone._id] ?? "" })}>Save notes</button>
              </details>
            </li>)}</ol>
        </section>

        {current.portfolioActions.length > 0 && <details className="roadmap-portfolio roadmap-extra"><summary>Portfolio project ideas ({current.portfolioActions.length})</summary><p className="mt-2 text-sm text-ink-soft">Practical work tied to the target skills.</p><ul className="mt-3 space-y-2">{current.portfolioActions.map((action) => <li key={action} className="flex gap-2 text-sm"><ArrowRight size={16} className="mt-0.5 shrink-0 text-bridge" aria-hidden /><span>{action}</span></li>)}</ul></details>}
        {actionError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{actionError}</p>}
      </main>}
    </div>}
    <ConfirmDialog open={deleteOpen} title="Delete this roadmap?" message="Its progress, private notes, and milestones will be permanently removed." confirmLabel="Delete roadmap" busy={busy} onCancel={() => setDeleteOpen(false)} onConfirm={() => void removeRoadmap()} />
  </div>;
}


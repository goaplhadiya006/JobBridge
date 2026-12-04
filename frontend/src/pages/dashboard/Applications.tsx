import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpRight, BellRing, Building2, CalendarDays, Clock3, ListFilter, MapPin, Search, Sparkles } from "lucide-react";
import { CardSkeletons } from "@/components/JobCard";
import Pagination from "@/components/Pagination";
import ScoreBadge from "@/components/ScoreBadge";
import StatusBadge from "@/components/StatusBadge";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { useToast } from "@/contexts/ToastContext";
import { errorMessage } from "@/services/api";
import { acceptInterviewRequest, cancelInterviewRequest, myApplicationsRequest, myInterviewsRequest, updateApplicationTrackerRequest, withdrawApplicationRequest, type InterviewSchedule } from "@/services/applicationService";
import type { Application, Pagination as P } from "@/types";
import { APPLICATION_STATUS_OPTIONS, timeAgo, typeLabel } from "@/utils/format";

const localDateTime = (value?: string) => {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export default function Applications() {
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const [items, setItems] = useState<Application[]>([]);
  const [interviews, setInterviews] = useState<InterviewSchedule[]>([]);
  const [pagination, setPagination] = useState<P | null>(null);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(() => searchParams.get("status") ?? "");
  const [view, setView] = useState<"list" | "timeline">("list");
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { notes: string; followUpAt: string; reminderAt: string; reminderChannel: "in_app" | "email" | "both"; reminderEnabled: boolean }>>({});

  useEffect(() => { const timer = window.setTimeout(() => { setSearch(query.trim()); setPage(1); }, 250); return () => window.clearTimeout(timer); }, [query]);
  const load = useCallback(async () => {
    setState("loading"); setError("");
    try {
      const [r, scheduled] = await Promise.all([myApplicationsRequest(page, { q: search || undefined, status: status || undefined }), myInterviewsRequest()]);
      setItems(r.applications); setPagination(r.pagination); setInterviews(scheduled);
      setDrafts((current) => {
        const next = { ...current };
        for (const a of r.applications) if (!next[a._id]) next[a._id] = {
          notes: a.candidateTracker?.notes ?? "", followUpAt: localDateTime(a.candidateTracker?.followUpAt),
          reminderAt: localDateTime(a.candidateTracker?.reminderAt), reminderChannel: a.candidateTracker?.reminderChannel ?? "in_app",
          reminderEnabled: a.candidateTracker?.reminderEnabled ?? false,
        };
        return next;
      });
      setState("ready");
    } catch (e) { setError(errorMessage(e)); setState("error"); }
  }, [page, search, status]);
  useEffect(() => { void load(); }, [load]);

  function changeDraft(id: string, patch: Partial<(typeof drafts)[string]>) {
    setDrafts((all) => ({ ...all, [id]: { ...all[id], notes: "", followUpAt: "", reminderAt: "", reminderChannel: "in_app", reminderEnabled: false, ...patch } }));
  }
  async function saveTracker(a: Application) {
    const d = drafts[a._id]; if (!d) return;
    setSaving(a._id);
    try {
      const updated = await updateApplicationTrackerRequest(a._id, {
        notes: d.notes, followUpAt: d.followUpAt ? new Date(d.followUpAt).toISOString() : null,
        reminderAt: d.reminderEnabled && d.reminderAt ? new Date(d.reminderAt).toISOString() : null,
        reminderChannel: d.reminderChannel, reminderEnabled: d.reminderEnabled && Boolean(d.reminderAt),
      });
      setItems((current) => current.map((item) => item._id === updated._id ? updated : item));
      toast.success("Private tracker details saved");
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setSaving(null); }
  }
  async function withdraw(a: Application) {
    if (!window.confirm(`Withdraw your application for ${a.job.title}?`)) return;
    setSaving(a._id);
    try { const updated = await withdrawApplicationRequest(a._id); setItems((current) => current.map((item) => item._id === updated._id ? updated : item)); toast.success("Application withdrawn"); }
    catch (e) { toast.error(errorMessage(e)); }
    finally { setSaving(null); }
  }
  async function acceptInterview(applicationId: string, slotId: string) {
    setSaving(applicationId);
    try { const updated = await acceptInterviewRequest(applicationId, slotId); setInterviews((all) => all.map((item) => item.application === applicationId ? updated : item)); toast.success("Interview time confirmed."); }
    catch (e) { toast.error(errorMessage(e)); }
    finally { setSaving(null); }
  }
  async function cancelInterview(applicationId: string) {
    if (!window.confirm("Cancel this interview? The recruiter will be notified.")) return;
    setSaving(applicationId);
    try { const updated = await cancelInterviewRequest(applicationId); setInterviews((all) => all.map((item) => item.application === applicationId ? updated : item)); toast.success("Interview cancelled."); }
    catch (e) { toast.error(errorMessage(e)); }
    finally { setSaving(null); }
  }

  const activeInterviewCount = interviews.filter((interview) => interview.status === "proposed" || interview.status === "confirmed").length;

  return <div className="candidate-tool candidate-tool--applications space-y-5">
    <header className="candidate-tool__heading flex flex-wrap items-end justify-between gap-3">
      <div><p className="candidate-tool__eyebrow">Your job search, organized</p><h1 className="text-2xl font-extrabold">Application tracker</h1><p className="mt-1 text-sm text-ink-soft">Keep an eye on progress, prepare for interviews, and plan your next follow-up.</p></div>
      <div className="candidate-applications__view-toggle flex rounded-xl border border-line bg-white p-1" aria-label="Application display">
        {(["list", "timeline"] as const).map((mode) => <button key={mode} type="button" onClick={() => setView(mode)} aria-pressed={view === mode} className={`rounded-md px-3 py-1.5 text-sm font-semibold capitalize ${view === mode ? "bg-bridge text-white" : "text-ink-soft hover:bg-paper"}`}>{mode}</button>)}
      </div>
    </header>
    {state === "ready" && <section className="candidate-applications__summary" aria-label="Application overview">
      <div><span className="candidate-applications__summary-icon"><Building2 size={17} aria-hidden /></span><p><strong>{pagination?.total ?? items.length}</strong><span>Total applications</span></p></div>
      <div><span className="candidate-applications__summary-icon"><CalendarDays size={17} aria-hidden /></span><p><strong>{activeInterviewCount}</strong><span>Active interview schedules</span></p></div>
      <p className="candidate-applications__summary-note"><Sparkles size={15} aria-hidden /> Status updates come from the employer. Notes and reminders are private to you.</p>
    </section>}
    <section className="candidate-applications__filters grid gap-3 rounded-xl border border-line bg-white p-4 sm:grid-cols-[minmax(0,1fr)_14rem]" aria-label="Filter applications">
      <label className="block text-sm font-semibold"><span className="flex items-center gap-2"><Search size={15} className="text-bridge" aria-hidden />Search jobs or companies</span><input className="input mt-1" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. Data Analyst or Acme" /></label>
      <label className="block text-sm font-semibold"><span className="flex items-center gap-2"><ListFilter size={15} className="text-bridge" aria-hidden />Status</span><select className="input mt-1" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{APPLICATION_STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
      {pagination && <div className="candidate-applications__result-count" aria-live="polite">Showing {items.length} of {pagination.total} applications{(search || status) && <button type="button" onClick={() => { setQuery(""); setStatus(""); setPage(1); }}>Clear filters</button>}</div>}
    </section>
    {state === "loading" && <CardSkeletons count={3} />}
    {state === "error" && <ErrorState message={error} onRetry={load} />}
    {state === "ready" && items.length === 0 && <EmptyState title={search || status ? "No applications match these filters" : "You haven't applied to anything yet"}>{search || status ? <button className="text-bridge hover:underline" onClick={() => { setQuery(""); setStatus(""); }}>Clear filters</button> : <Link className="text-bridge hover:underline" to="/jobs">Browse jobs</Link>}</EmptyState>}
    {state === "ready" && items.length > 0 && <ul className="space-y-4">
      {items.map((a) => {
        const draft = drafts[a._id] ?? { notes: "", followUpAt: "", reminderAt: "", reminderChannel: "in_app" as const, reminderEnabled: false };
        return <li key={a._id} className="candidate-applications__item overflow-hidden rounded-xl border border-line bg-white shadow-sm">
          <article className="p-4 sm:p-5">
            <div className="candidate-applications__card-head flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3"><span className="candidate-applications__company-mark" aria-hidden="true">{a.job.company.name.trim().charAt(0).toUpperCase()}</span><div className="min-w-0"><Link to={`/jobs/${a.job._id}`} className="inline-flex max-w-full items-center gap-1 break-words text-lg font-bold hover:text-bridge">{a.job.title}<ArrowUpRight size={15} className="shrink-0 opacity-50" aria-hidden /></Link><p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-slate-600"><Building2 size={14} aria-hidden />{a.job.company.name}</p><div className="candidate-applications__meta mt-2 flex flex-wrap gap-x-4 gap-y-1"><span><CalendarDays size={13} aria-hidden />Applied {timeAgo(a.createdAt)}</span><span><Clock3 size={13} aria-hidden />{typeLabel(a.job.type)}</span>{a.job.location && <span><MapPin size={13} aria-hidden />{a.job.location}</span>}</div></div></div>
              <div className="candidate-applications__badges flex flex-wrap items-center gap-2"><ScoreBadge score={a.matchScore} /><StatusBadge status={a.status} /></div>
            </div>
            {view === "timeline" && <div className="mt-5 border-l-2 border-bridge-tint pl-4" aria-label="Application status history">
              {a.statusHistory?.length ? a.statusHistory.map((event, i) => <div key={`${event.status}-${event.changedAt}-${i}`} className="relative mb-3 last:mb-0"><span className="absolute -left-[1.38rem] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-bridge" /><p className="text-sm font-semibold">{APPLICATION_STATUS_OPTIONS.find((o) => o.value === event.status)?.label ?? event.status}</p><p className="text-xs text-ink-soft">{new Date(event.changedAt).toLocaleString()} · {event.actorType === "candidate" ? "You" : event.actorType === "system" ? "System" : "Recruiter"}</p></div>) : <p className="text-sm text-ink-soft">Current recorded status: {APPLICATION_STATUS_OPTIONS.find((o) => o.value === a.status)?.label ?? a.status}. Earlier status events are not available for this application.</p>}
            </div>}
            {(() => {
              const interview = interviews.find((item) => item.application === a._id);
              if (!interview) return null;
              const formatInterviewDate = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZoneName: "short" }).format(new Date(value));
              return <section className="mt-4 rounded-lg border border-bridge-tint bg-bridge-tint/20 p-4" aria-label="Interview schedule">
                <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">Interview · {interview.interviewType} · {interview.durationMinutes} min</h2><span className="rounded-full bg-white px-3 py-1 text-xs font-semibold capitalize">{interview.status}</span></div>
                {interview.status === "proposed" && <><p className="mt-2 text-sm text-ink-soft">Choose one of the proposed times. Displayed in your device timezone.</p><ul className="mt-2 grid gap-2 sm:grid-cols-2">{interview.slots.map((slot) => <li key={slot._id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-3"><span className="text-sm font-medium">{formatInterviewDate(slot.startAt)}</span><button type="button" className="btn-primary" disabled={saving === a._id} onClick={() => void acceptInterview(a._id, slot._id)}>Choose this time</button></li>)}</ul></>}
                {interview.selectedSlot && <p className="mt-2 text-sm font-semibold">{interview.status === "confirmed" ? "Confirmed for " : "Previously scheduled for "}{formatInterviewDate(interview.selectedSlot)}</p>}
                {interview.status === "confirmed" && interview.meetingInstructions && <div className="mt-2 rounded-md bg-white p-3 text-sm"><p className="font-semibold">Private meeting instructions</p><p className="mt-1 whitespace-pre-wrap">{interview.meetingInstructions}</p></div>}
                {interview.audit.length > 0 && <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold">Interview history</summary><ol className="mt-2 space-y-1">{[...interview.audit].reverse().map((event, i) => <li key={`${event.at}-${i}`}>{event.action} · {formatInterviewDate(event.at)}{event.note && <span className="block text-ink-soft">{event.note}</span>}</li>)}</ol></details>}
                {interview.status === "confirmed" && <button type="button" className="mt-3 rounded-lg border border-line bg-white px-4 py-2 text-sm font-semibold text-ink-soft hover:text-red-700" disabled={saving === a._id} onClick={() => void cancelInterview(a._id)}>Cancel interview</button>}
              </section>;
            })()}
            <details className="candidate-applications__notes mt-4 border-t border-line pt-3"><summary className="cursor-pointer font-semibold text-ink"><span>Private notes & follow-up</span><small><BellRing size={13} aria-hidden />Personal reminder settings</small></summary>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-semibold sm:col-span-2">Private notes<textarea className="input mt-1 min-h-24 resize-y" maxLength={2000} value={draft.notes} onChange={(e) => changeDraft(a._id, { notes: e.target.value })} placeholder="Notes only you can see" /><span className="mt-1 block text-xs font-normal text-ink-soft">Only visible to you · {draft.notes.length}/2000</span></label>
                <label className="text-sm font-semibold">Follow-up date<input type="datetime-local" className="input mt-1" value={draft.followUpAt} onChange={(e) => changeDraft(a._id, { followUpAt: e.target.value })} /></label>
                <label className="text-sm font-semibold">Reminder date<input type="datetime-local" className="input mt-1" value={draft.reminderAt} onChange={(e) => changeDraft(a._id, { reminderAt: e.target.value })} /></label>
                <label className="text-sm font-semibold">Reminder delivery<select className="input mt-1" value={draft.reminderChannel} onChange={(e) => changeDraft(a._id, { reminderChannel: e.target.value as typeof draft.reminderChannel })}><option value="in_app">In-app</option><option value="email">Email (if enabled in Settings)</option><option value="both">Both (respecting Settings)</option></select></label>
                <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={draft.reminderEnabled} onChange={(e) => changeDraft(a._id, { reminderEnabled: e.target.checked })} />Enable reminder</label>
                <div className="flex flex-wrap items-center gap-2 sm:col-span-2"><button type="button" className="btn-primary" disabled={saving === a._id} onClick={() => void saveTracker(a)}>{saving === a._id ? "Saving…" : "Save tracker details"}</button>{!["selected", "rejected", "withdrawn"].includes(a.status) && <button type="button" className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink-soft hover:border-red-300 hover:text-red-700" disabled={saving === a._id} onClick={() => void withdraw(a)}>Withdraw application</button>}</div>
              </div>
            </details>
          </article>
        </li>;
      })}
    </ul>}
    {pagination && pagination.pages > 1 && <Pagination p={pagination} onPage={setPage} />}
  </div>;
}

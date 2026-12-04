import { useEffect, useState } from "react";
import { useToast } from "@/contexts/ToastContext";
import { cancelInterviewRequest, getInterviewRequest, proposeInterviewRequest, type InterviewSchedule } from "@/services/applicationService";
import { errorMessage } from "@/services/api";

const localInput = (date?: string) => {
  if (!date) return "";
  const d = new Date(date);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const displayDate = (date?: string) => date ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZoneName: "short" }).format(new Date(date)) : "";

export default function InterviewSchedulingPanel({ applicationId }: { applicationId: string }) {
  const toast = useToast();
  const [interview, setInterview] = useState<InterviewSchedule | null>(null);
  const [busy, setBusy] = useState(false);
  const [slots, setSlots] = useState<string[]>([""]);
  const [interviewType, setType] = useState<InterviewSchedule["interviewType"]>("hr");
  const [durationMinutes, setDuration] = useState(30);
  const [meetingInstructions, setInstructions] = useState("");
  const [note, setNote] = useState("");
  const [loadError, setLoadError] = useState("");
  const reload = async () => {
    try { const value = await getInterviewRequest(applicationId); setInterview(value); setLoadError(""); if (value) { setSlots(value.slots.map((s) => localInput(s.startAt))); setType(value.interviewType); setDuration(value.durationMinutes); setInstructions(value.meetingInstructions); } }
    catch (e) { setLoadError(errorMessage(e)); }
  };
  useEffect(() => { void reload(); }, [applicationId]);
  async function save() {
    const valid = slots.filter(Boolean);
    if (!valid.length) { toast.error("Add at least one interview time."); return; }
    setBusy(true);
    try {
      const saved = await proposeInterviewRequest(applicationId, { interviewType, durationMinutes, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", meetingInstructions: meetingInstructions.trim(), slots: valid.map((value) => new Date(value).toISOString()), note: note.trim() || undefined });
      setInterview(saved); setNote(""); toast.success("Interview time options sent to the candidate.");
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setBusy(false); }
  }
  async function cancel() {
    if (!window.confirm("Cancel this interview schedule?")) return;
    setBusy(true);
    try { setInterview(await cancelInterviewRequest(applicationId)); toast.success("Interview cancelled."); }
    catch (e) { toast.error(errorMessage(e)); }
    finally { setBusy(false); }
  }
  return <section className="rounded-lg border border-line dark:border-slate-800 bg-white dark:bg-slate-900/90 p-5 text-ink dark:text-slate-100" aria-labelledby="interview-h">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 id="interview-h" className="font-bold text-ink dark:text-slate-100">Interview scheduling</h2><p className="mt-1 text-sm text-ink-soft dark:text-slate-400">Offer times in your timezone. The candidate chooses one.</p></div>{interview && <span className="rounded-full bg-paper dark:bg-slate-800 border border-line/40 dark:border-slate-700/60 px-3 py-1 text-xs font-semibold capitalize text-ink dark:text-slate-300">{interview.status}</span>}</div>
    {loadError && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">{loadError}</p>}
    {interview?.selectedSlot && <div className="mt-3 rounded-lg bg-bridge-tint/30 dark:bg-teal-950/40 border border-bridge/20 p-3 text-sm"><p className="font-semibold text-ink dark:text-slate-100">{interview.status === "confirmed" ? "Confirmed" : "Previously booked"}: {displayDate(interview.selectedSlot)}</p><p className="text-ink-soft dark:text-slate-300">{interview.durationMinutes} minutes · {interview.interviewType}</p>{interview.meetingInstructions && <p className="mt-2 whitespace-pre-wrap text-ink dark:text-slate-200">{interview.meetingInstructions}</p>}</div>}
    {interview?.audit?.length ? <details className="mt-3 text-sm text-ink dark:text-slate-200"><summary className="cursor-pointer font-semibold">Scheduling history</summary><ol className="mt-2 space-y-2">{[...interview.audit].reverse().map((event, i) => <li key={`${event.at}-${i}`}>{event.action} · {displayDate(event.at)}{event.note && <span className="block text-ink-soft dark:text-slate-400">{event.note}</span>}</li>)}</ol></details> : null}
    {interview?.status !== "cancelled" && interview?.status !== "completed" && <div className="mt-4 grid gap-3 border-t border-line dark:border-slate-800 pt-4 sm:grid-cols-2">
      <label className="text-sm font-semibold text-ink dark:text-slate-200">Interview type<select className="input mt-1" value={interviewType} onChange={(e) => setType(e.target.value as typeof interviewType)}><option value="hr">HR</option><option value="technical">Technical</option><option value="behavioral">Behavioral</option><option value="other">Other</option></select></label>
      <label className="text-sm font-semibold text-ink dark:text-slate-200">Duration<select className="input mt-1" value={durationMinutes} onChange={(e) => setDuration(Number(e.target.value))}>{[15, 30, 45, 60, 90, 120].map((n) => <option key={n} value={n}>{n} minutes</option>)}</select></label>
      <div className="sm:col-span-2"><p className="text-sm font-semibold text-ink dark:text-slate-200">Proposed times ({Intl.DateTimeFormat().resolvedOptions().timeZone || "local timezone"})</p><div className="mt-2 grid gap-2 sm:grid-cols-2">{slots.map((slot, i) => <div key={i} className="flex gap-2"><input aria-label={`Interview option ${i + 1}`} className="input min-w-0" type="datetime-local" value={slot} onChange={(e) => setSlots((all) => all.map((v, j) => i === j ? e.target.value : v))} />{slots.length > 1 && <button type="button" className="btn-ghost px-3" aria-label={`Remove option ${i + 1}`} onClick={() => setSlots((all) => all.filter((_, j) => i !== j))}>×</button>}</div>)}</div><button type="button" className="mt-2 text-sm font-semibold text-bridge hover:underline dark:text-teal-400" disabled={slots.length >= 10} onClick={() => setSlots((all) => [...all, ""])}>Add another time</button></div>
      <label className="text-sm font-semibold sm:col-span-2 text-ink dark:text-slate-200">Private meeting instructions<textarea className="input mt-1 min-h-20" maxLength={2000} value={meetingInstructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Meeting link or instructions (visible only to the candidate and recruiter)" /></label>
      <label className="text-sm font-semibold sm:col-span-2 text-ink dark:text-slate-200">Note for scheduling history<input className="input mt-1" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional rescheduling note" /></label>
      <div className="flex flex-wrap gap-2 sm:col-span-2"><button type="button" className="btn-primary" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : interview ? "Propose or reschedule" : "Propose interview times"}</button>{interview && <button type="button" className="btn-ghost" disabled={busy} onClick={() => void cancel()}>Cancel interview</button>}</div>
    </div>}
    {(interview?.status === "cancelled" || interview?.status === "completed") && <p className="mt-3 text-sm text-ink-soft dark:text-slate-400">This interview is {interview.status}.</p>}
  </section>;
}

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Clock3, Video } from "lucide-react";
import { Link } from "react-router-dom";
import { CardSkeletons } from "@/components/JobCard";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { errorMessage } from "@/services/api";
import { recruiterInterviewsRequest, type RecruiterInterview } from "@/services/applicationService";

const dateTime = (value?: string) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "short", timeZoneName: "short" }).format(new Date(value)) : "";
const object = <T extends object>(value: T | string): value is T => typeof value !== "string";

export default function RecruiterInterviews() {
  const [interviews, setInterviews] = useState<RecruiterInterview[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setState("loading"); setError("");
    try { setInterviews(await recruiterInterviewsRequest()); setState("ready"); }
    catch (e) { setError(errorMessage(e)); setState("error"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return <main className="space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-bridge">Recruiter workspace</p><h1 className="mt-1 text-2xl font-extrabold">Interview scheduling</h1><p className="mt-1 text-sm text-ink-soft">Review proposed times and confirmed interviews for your applications.</p></div><Link to="/recruiter/applications" className="btn-primary">Open applications</Link></header>
    {state === "loading" && <CardSkeletons count={3} />}
    {state === "error" && <ErrorState message={error} onRetry={() => void load()} />}
    {state === "ready" && interviews.length === 0 && <EmptyState title="No interviews scheduled yet">Open an application to propose interview times. Your pending proposals and confirmed interviews will appear here.</EmptyState>}
    {state === "ready" && interviews.length > 0 && <ul className="space-y-3">{interviews.map((interview) => {
      const application = object(interview.application) ? interview.application : null;
      const candidate = application && object(application.user) ? application.user : null;
      const job = application && object(application.job) ? application.job : null;
      const company = job && object(job.company) ? job.company : null;
      return <li key={interview._id} className="rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h2 className="text-lg font-bold">{job?.title ?? "Job application"}</h2><p className="text-sm text-ink-soft">{candidate?.name ?? "Candidate"}{candidate?.headline ? ` · ${candidate.headline}` : ""}{company?.name ? ` · ${company.name}` : ""}</p></div><span className="rounded-full bg-bridge-tint px-3 py-1 text-sm font-semibold capitalize text-bridge-dark">{interview.status}</span></div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {interview.status === "proposed" ? <section className="rounded-lg bg-paper/70 p-3"><h3 className="flex items-center gap-2 text-sm font-bold"><CalendarDays className="h-4 w-4 text-bridge" aria-hidden />Proposed times</h3><ul className="mt-2 space-y-1 text-sm">{interview.slots.map((slot) => <li key={slot._id}>{dateTime(slot.startAt)}</li>)}</ul></section> : interview.selectedSlot ? <section className="rounded-lg bg-paper/70 p-3"><h3 className="flex items-center gap-2 text-sm font-bold"><CalendarDays className="h-4 w-4 text-bridge" aria-hidden />{interview.status === "confirmed" ? "Confirmed time" : "Scheduled time"}</h3><p className="mt-2 text-sm">{dateTime(interview.selectedSlot)}</p></section> : null}
          <section className="rounded-lg bg-paper/70 p-3"><h3 className="flex items-center gap-2 text-sm font-bold"><Clock3 className="h-4 w-4 text-bridge" aria-hidden />Interview details</h3><p className="mt-2 text-sm capitalize">{interview.interviewType} · {interview.durationMinutes} minutes · {interview.timezone}</p>{interview.status === "confirmed" && interview.meetingInstructions && <p className="mt-2 flex items-start gap-2 whitespace-pre-wrap break-words text-sm"><Video className="mt-0.5 h-4 w-4 shrink-0 text-bridge" aria-hidden />{interview.meetingInstructions}</p>}</section>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-ink-soft">Times shown in your device timezone. Meeting instructions are private to participants.</p>{application && <Link to={`/recruiter/applications/${application._id}`} className="btn-ghost">Open application and manage interview</Link>}</div>
      </li>;
    })}</ul>}
  </main>;
}

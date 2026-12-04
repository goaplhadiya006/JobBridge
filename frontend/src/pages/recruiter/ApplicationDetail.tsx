import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CardSkeletons } from "@/components/JobCard";
import StatusBadge from "@/components/StatusBadge";
import { ErrorState } from "@/components/StateMessage";
import { useToast } from "@/contexts/ToastContext";
import { errorMessage } from "@/services/api";
import MatchView from "@/components/MatchView";
import { getApplicationRequest, rescoreApplicationRequest, setApplicationStatusRequest } from "@/services/applicationService";
import { openResumeRequest } from "@/services/resumeService";
import type { Application, ApplicationStatus } from "@/types";
import { RECRUITER_APPLICATION_STATUS_OPTIONS } from "@/utils/format";
import InterviewSchedulingPanel from "@/components/InterviewSchedulingPanel";

export default function ApplicationDetail() {
  const { id = "" } = useParams();
  const toast = useToast();
  const [app, setApp] = useState<Application | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { getApplicationRequest(id).then(setApp).catch((e) => setError(errorMessage(e))); }, [id]);

  async function change(status: ApplicationStatus) {
    if (!app || status === app.status) return;
    setBusy(true);
    try { const u = await setApplicationStatusRequest(app._id, status); setApp({ ...app, status: u.status }); toast.success("Status updated. The candidate has been notified."); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }

  async function rescore() {
    if (!app) return;
    setBusy(true);
    try { setApp(await rescoreApplicationRequest(app._id)); toast.success("Match score updated"); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }

  async function viewResume(id: string) {
    setBusy(true);
    try { await openResumeRequest(id); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }

  if (error) return <div className="space-y-4"><ErrorState message={error} /><Link to="/recruiter/applications" className="btn-ghost">Back</Link></div>;
  if (!app) return <CardSkeletons count={2} />;
  const c = typeof app.user === "string" ? null : app.user;

  return (
    <div className="space-y-4">
      <Link to="/recruiter/applications" className="text-sm text-bridge hover:underline">← All applications</Link>
      <div className="rounded-lg border border-line bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-2xl font-extrabold">{c?.name}</h1>
            <p className="text-ink-soft">{c?.headline}</p>
            <p className="mt-1 text-sm">Applied for <Link className="text-bridge hover:underline" to={`/jobs/${app.job._id}`}>{app.job.title}</Link></p>
          </div>
          <StatusBadge status={app.status} />
        </div>
        <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="font-semibold">Email</dt><dd><a className="text-bridge hover:underline" href={`mailto:${c?.email}`}>{c?.email}</a></dd></div>
          {c?.phone && <div><dt className="font-semibold">Phone</dt><dd>{c.phone}</dd></div>}
          {c?.location && <div><dt className="font-semibold">Location</dt><dd>{c.location}</dd></div>}
        </dl>
      </div>

      <section className="rounded-lg border border-line bg-white p-5" aria-labelledby="status-h">
        <h2 id="status-h" className="font-bold">Change status</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {RECRUITER_APPLICATION_STATUS_OPTIONS.map((o) => (
            <button key={o.value} className={app.status === o.value ? "btn-primary" : "btn-ghost"} disabled={busy} aria-pressed={app.status === o.value} onClick={() => change(o.value)}>{o.label}</button>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-line bg-white p-5" aria-labelledby="resume-h">
        <h2 id="resume-h" className="font-bold">Resume</h2>
        {app.resume && typeof app.resume !== "string" ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-sm">
            <p><span className="break-all font-medium">{app.resume.originalName}</span> <span className="text-ink-soft">· {app.resume.pageCount} {app.resume.pageCount === 1 ? "page" : "pages"}</span></p>
            <button className="btn-primary" onClick={() => viewResume((app.resume as { _id: string })._id)} disabled={busy}>Open PDF</button>
          </div>
        ) : (
          <p className="mt-2 text-sm text-ink-soft">{app.resume ? "Resume attached." : "No resume is attached to this application (the candidate didn't attach one, or removed it)."}</p>
        )}
      </section>

      <InterviewSchedulingPanel applicationId={app._id} />

      {app.coverLetter && <section className="rounded-lg border border-line bg-white p-5"><h2 className="font-bold">Cover letter</h2><p className="mt-2 whitespace-pre-line text-sm">{app.coverLetter}</p></section>}
      {c && (c.skills?.length ?? 0) > 0 && (
        <section className="rounded-lg border border-line bg-white p-5"><h2 className="font-bold">Skills</h2>
          <ul className="mt-2 flex flex-wrap gap-2">{c.skills.map((s) => <li key={s} className="rounded bg-paper px-2 py-1 text-xs font-medium">{s}</li>)}</ul>
        </section>
      )}
      {c?.education && c.education.length > 0 && (
        <section className="rounded-lg border border-line bg-white p-5"><h2 className="font-bold">Education</h2>
          <ul className="mt-2 space-y-1 text-sm">{c.education.map((e, i) => <li key={i}>{[e.degree, e.fieldOfStudy].filter(Boolean).join(", ")} · {e.institution}{e.endYear && ` (${e.endYear})`}</li>)}</ul>
        </section>
      )}
      {c?.experience && c.experience.length > 0 && (
        <section className="rounded-lg border border-line bg-white p-5"><h2 className="font-bold">Experience</h2>
          <ul className="mt-2 space-y-2 text-sm">{c.experience.map((x, i) => <li key={i}><span className="font-semibold">{x.title}</span> at {x.company} ({x.startDate} to {x.endDate || "present"}){x.description && <p className="text-ink-soft">{x.description}</p>}</li>)}</ul>
        </section>
      )}
      <section className="rounded-lg border border-line bg-white p-5" aria-labelledby="match-h">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="match-h" className="font-bold">AI match</h2>
          <button className="btn-ghost" onClick={rescore} disabled={busy}>{app.matchScore === undefined ? "Calculate match" : "Re-score with current profile"}</button>
        </div>
        {app.matchScore !== undefined && app.matchDetails ? (
          <div className="mt-3">
            <MatchView data={{ matchScore: app.matchScore, verdict: app.matchDetails.verdict, matchingSkills: app.matchingSkills, missingSkillDetails: app.matchDetails.missingSkillDetails,
              experienceMatch: app.matchDetails.experienceMatch, educationMatch: app.matchDetails.educationMatch, explanations: app.matchDetails.explanations, components: app.matchDetails.components }} />
            <p className="mt-3 text-xs text-ink-soft">Scored {new Date(app.matchDetails.computedAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}. {app.matchDetails.basis.notes.join(" ")}</p>
          </div>
        ) : (
          <p className="mt-2 text-sm text-ink-soft">No score yet. The AI service may have been unavailable when this candidate applied, or they had no skills or resume on file. Use "Calculate match" to try again.</p>
        )}
      </section>
    </div>
  );
}

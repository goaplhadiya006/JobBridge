import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ConfirmDialog from "@/components/ConfirmDialog";
import { CardSkeletons } from "@/components/JobCard";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { useToast } from "@/contexts/ToastContext";
import { errorMessage } from "@/services/api";
import { deleteJobRequest, myJobsRequest, setJobStatusRequest } from "@/services/jobService";
import type { Job, JobStatus } from "@/types";
import { timeAgo, typeLabel } from "@/utils/format";

const badge: Record<JobStatus, string> = { draft: "bg-paper text-ink-soft", published: "bg-bridge-tint text-bridge-dark", closed: "bg-red-50 text-red-800" };

export default function MyJobs() {
  const toast = useToast();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [toDelete, setToDelete] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setState("loading");
    try { setJobs(await myJobsRequest()); setState("ready"); } catch (e) { setError(errorMessage(e)); setState("error"); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function changeStatus(job: Job, status: JobStatus) {
    try {
      const updated = await setJobStatusRequest(job._id, status);
      setJobs((all) => all.map((j) => (j._id === job._id ? { ...j, status: updated.status, publishedAt: updated.publishedAt } : j)));
      toast.success(status === "published" ? "Job published" : status === "closed" ? "Job closed" : "Moved to drafts");
    } catch (e) { toast.error(errorMessage(e)); }
  }
  async function confirmDelete() {
    if (!toDelete) return;
    setBusy(true);
    try { await deleteJobRequest(toDelete._id); setJobs((all) => all.filter((j) => j._id !== toDelete._id)); toast.success("Job deleted"); setToDelete(null); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">My jobs</h1>
        <Link to="/recruiter/jobs/create" className="btn-primary">Post a job</Link>
      </div>
      {state === "loading" && <CardSkeletons count={3} />}
      {state === "error" && <ErrorState message={error} onRetry={load} />}
      {state === "ready" && jobs.length === 0 && <EmptyState title="You haven't posted anything yet"><Link className="text-bridge hover:underline" to="/recruiter/jobs/create">Post your first job or internship</Link></EmptyState>}
      {state === "ready" && jobs.length > 0 && (
        <ul className="space-y-3">
          {jobs.map((j) => (
            <li key={j._id} className="rounded-lg border border-line bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <Link to={`/jobs/${j._id}`} className="font-bold hover:text-bridge">{j.title}</Link>
                  <p className="text-sm text-ink-soft">{typeLabel(j.type)} · {j.location} · created {timeAgo(j.createdAt)}</p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${badge[j.status]}`}>{j.isBlocked ? "blocked" : j.status}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link to={`/recruiter/jobs/${j._id}/edit`} className="btn-ghost">Edit</Link>
                {j.status !== "published" && !j.isBlocked && <button className="btn-ghost" onClick={() => changeStatus(j, "published")}>Publish</button>}
                {j.status === "published" && <button className="btn-ghost" onClick={() => changeStatus(j, "closed")}>Close</button>}
                {j.status === "published" && <button className="btn-ghost" onClick={() => changeStatus(j, "draft")}>Unpublish</button>}
                <button className="btn-ghost text-red-700" onClick={() => setToDelete(j)}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={Boolean(toDelete)} title="Delete this job?" message={`"${toDelete?.title ?? ""}" will be permanently removed.`} confirmLabel="Delete" busy={busy} onConfirm={confirmDelete} onCancel={() => setToDelete(null)} />
    </div>
  );
}

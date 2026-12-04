import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bookmark, BookmarkCheck, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { errorMessage } from "@/services/api";
import {
  applyRequest,
  saveJobRequest,
  unsaveJobRequest,
} from "@/services/applicationService";
import { myResumesRequest } from "@/services/resumeService";
import type { Job, JobViewer, Resume } from "@/types";

export default function ApplyPanel({
  job,
  initial,
  onResumeChange,
}: {
  job: Job;
  initial?: JobViewer;
  onResumeChange?: (id: string) => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const { pathname } = useLocation();

  const [viewer, setViewer] = useState<JobViewer>(
    initial ?? { applied: false, saved: false },
  );
  const [cover, setCover] = useState("");
  const [busy, setBusy] = useState(false);
  const [resumes, setResumes] = useState<Resume[] | null>(null);
  const [resumeId, setResumeId] = useState("");

  const isSeeker = user?.role === "job_seeker";

  useEffect(() => {
    setViewer(initial ?? { applied: false, saved: false });
  }, [initial, job._id]);

  useEffect(() => {
    if (!isSeeker || viewer.applied) {
      setResumes(null);
      return;
    }

    myResumesRequest()
      .then((data) => {
        setResumes(data.resumes);
        const selected =
          data.resumes.find((resume) => resume.isPrimary)?._id ??
          data.resumes[0]?._id ??
          "";

        setResumeId(selected);
        onResumeChange?.(selected);
      })
      .catch(() => setResumes([]));
  }, [isSeeker, viewer.applied, job._id]);

  const expired = Boolean(
    job.deadline && new Date(job.deadline).getTime() < Date.now(),
  );

  const live =
    job.status === "published" && !job.isBlocked && !expired;

  async function apply() {
    if (!user) {
      toast.error("Please log in as a job seeker to apply.");
      return;
    }

    if (!live || user.role !== "job_seeker" || viewer.applied) {
      return;
    }

    setBusy(true);

    try {
      await applyRequest(job._id, cover, resumeId);
      setViewer((current) => ({ ...current, applied: true }));
      toast.success("Application submitted");
      window.dispatchEvent(new Event("notifications:changed"));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function toggleSave() {
    if (!user || user.role !== "job_seeker") {
      toast.error("Log in as a job seeker to save jobs.");
      return;
    }

    try {
      if (viewer.saved) {
        await unsaveJobRequest(job._id);
        toast.success("Removed from saved jobs");
      } else {
        await saveJobRequest(job._id);
        toast.success("Job saved");
      }

      setViewer((current) => ({
        ...current,
        saved: !current.saved,
      }));
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  return (
    <div className="job-apply-card space-y-3 rounded-lg border border-line dark:border-slate-800 bg-white dark:bg-slate-900/90 p-5 dark:text-slate-100">
      <h2 className="text-lg font-bold text-ink dark:text-slate-100">Apply for this job</h2>

      {!user ? (
        <>
          <p className="text-sm text-ink-soft dark:text-slate-400">
            Log in as a job seeker to apply for this position.
          </p>

          {live ? (
            <>
              <Link
                to="/login"
                state={{ from: pathname }}
                className="btn-primary block w-full text-center"
              >
                Log in to apply
              </Link>

              <Link
                to="/register"
                className="btn-ghost block w-full text-center"
              >
                Create an account
              </Link>
            </>
          ) : (
            <p className="text-sm text-ink-soft">
              {expired
                ? "The application deadline has passed."
                : "This job is not accepting applications."}
            </p>
          )}
        </>
      ) : user.role !== "job_seeker" ? (
        <p className="text-sm text-ink-soft">
          Only job seekers can apply for this position.
        </p>
      ) : viewer.applied ? (
        <p className="flex items-center gap-2 text-sm font-semibold text-bridge-dark">
          <CheckCircle2 className="h-4 w-4" aria-hidden />
          You've applied.
          <Link
            to="/dashboard/applications"
            className="underline"
          >
            Track it
          </Link>
        </p>
      ) : live ? (
        <>
          {resumes && resumes.length > 0 ? (
            <>
              <label
                htmlFor="resume-pick"
                className="block text-sm font-semibold"
              >
                Resume
              </label>

              <select
                id="resume-pick"
                className="input w-full"
                value={resumeId}
                onChange={(event) => {
                  setResumeId(event.target.value);
                  onResumeChange?.(event.target.value);
                }}
              >
                {resumes.map((resume) => (
                  <option key={resume._id} value={resume._id}>
                    {resume.originalName}
                    {resume.isPrimary ? " (primary)" : ""}
                  </option>
                ))}
              </select>
            </>
          ) : resumes ? (
            <p className="text-sm text-ink-soft">
              No resume found. You can{" "}
              <Link
                to="/dashboard/resume"
                className="text-bridge underline"
              >
                upload a resume
              </Link>{" "}
              or continue without one.
            </p>
          ) : (
            <p className="text-sm text-ink-soft">
              Loading resume information…
            </p>
          )}

          <label
            htmlFor="cover"
            className="block text-sm font-semibold"
          >
            Cover letter{" "}
            <span className="font-normal text-ink-soft">
              (optional)
            </span>
          </label>

          <textarea
            id="cover"
            rows={5}
            maxLength={3000}
            className="input w-full"
            value={cover}
            onChange={(event) => setCover(event.target.value)}
            placeholder="Tell the employer why you're a good fit..."
          />

          <button
            type="button"
            className="btn-primary w-full"
            onClick={apply}
            disabled={busy}
          >
            {busy ? "Submitting..." : "Apply now"}
          </button>
        </>
      ) : (
        <p className="text-sm text-ink-soft">
          {expired
            ? "The application deadline has passed."
            : "This job is not accepting applications."}
        </p>
      )}

      {user?.role === "job_seeker" && (
        <button
          type="button"
          className="btn-ghost flex w-full items-center justify-center gap-2"
          onClick={toggleSave}
          aria-pressed={viewer.saved}
        >
          {viewer.saved ? (
            <BookmarkCheck className="h-4 w-4" aria-hidden />
          ) : (
            <Bookmark className="h-4 w-4" aria-hidden />
          )}
          {viewer.saved ? "Saved" : "Save job"}
        </button>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Building2,
  BadgeCheck,
  Calendar,
  GraduationCap,
  MapPin,
  Users,
  ArrowLeft,
  BriefcaseBusiness,
} from "lucide-react";
import { CardSkeletons } from "@/components/JobCard";
import { ErrorState } from "@/components/StateMessage";
import { errorMessage } from "@/services/api";
import { getJobWithViewerRequest } from "@/services/jobService";
import MatchPanel from "@/components/MatchPanel";
import SeoMetadata from "@/components/SeoMetadata";
import SuspiciousReportAction from "@/components/SuspiciousReportAction";
import { useAuth } from "@/contexts/AuthContext";
import ApplyPanel from "./ApplyPanel";
import type { Job, JobViewer } from "@/types";
import {
  EDUCATION_LEVELS,
  EXPERIENCE_LEVELS,
  formatSalary,
  timeAgo,
  typeLabel,
} from "@/utils/format";

export default function JobDetail() {
  const { id = "" } = useParams();

  const [job, setJob] = useState<Job | null>(null);
  const [viewer, setViewer] = useState<JobViewer | undefined>();
  const [error, setError] = useState("");
  const [resumeId, setResumeId] = useState<string | undefined>();

  const { user } = useAuth();

  useEffect(() => {
    setJob(null);
    setError("");
    setViewer(undefined);
    setResumeId(undefined);

    getJobWithViewerRequest(id)
      .then((r) => {
        setJob(r.job);
        setViewer(r.viewer);
      })
      .catch((e) => {
        setError(errorMessage(e));
      });
  }, [id]);

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ErrorState message={error} />
        <Link to="/jobs" className="btn-ghost mt-4">
          Back to jobs
        </Link>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <CardSkeletons count={2} />
      </div>
    );
  }

  const companySlug = job.company?.slug;
  const companyName = job.company?.name ?? "Company";

  const salary = formatSalary(job.salary, job.type === "internship");
  const exp = EXPERIENCE_LEVELS.find(
    (l) => l.value === job.experienceLevel,
  )?.label;
  const edu = EDUCATION_LEVELS.find(
    (l) => l.value === job.educationLevel,
  )?.label;

  const notLive = job.status !== "published" || job.isBlocked;
  const notExpired = !job.deadline || new Date(job.deadline).getTime() > Date.now();
  const publiclyIndexable = !notLive && notExpired;
  const pageDescription = `${job.title} at ${companyName}. ${job.description.replace(/\s+/g, " ").slice(0, 125)}`.slice(0, 160);

  return (
    <>
      <SeoMetadata title={`${job.title} at ${companyName} | JobBridge`} description={pageDescription} indexable={publiclyIndexable} />
    <main className="job-detail-page mx-auto max-w-6xl px-4 py-7 sm:px-6">
      <Link to="/jobs" className="job-detail-back"><ArrowLeft aria-hidden /> Browse jobs</Link>
      <div className="job-detail-layout mt-5">
      <div className="min-w-0">
        {notLive && (
          <p
            role="status"
            className="mb-4 rounded-md border border-signal bg-white px-4 py-3 text-sm"
          >
            Only you can see this listing: it is{" "}
            {job.isBlocked ? "blocked by a moderator" : job.status}.
          </p>
        )}

        <div className="job-detail-hero">
          <div className="job-detail-company-mark" aria-hidden><BriefcaseBusiness /></div>
          <div className="job-detail-hero-content">
          <div className="flex flex-wrap items-center gap-2"><span className="job-detail-type">{typeLabel(job.type)}</span>{job.company.isVerified && <span className="job-detail-verified"><BadgeCheck aria-hidden /> Verified company</span>}</div>
          <h1>{job.title}</h1>
          <p className="job-detail-company">
            <Building2 className="h-4 w-4" aria-hidden />

            {companySlug ? (
              <Link
                className="hover:underline"
                to={`/companies/${companySlug}`}
              >
                {companyName}
              </Link>
            ) : (
              <span>{companyName}</span>
            )}
          </p>
          </div>

          <dl className="job-detail-facts">
            <div className="job-detail-fact">
              <MapPin className="h-4 w-4 text-bridge" aria-hidden />
              <dt className="sr-only">Location</dt>
              <dd>
                {job.location}
                {job.workplaceType === "hybrid" ? " (hybrid)" : (job.workplaceType ?? (job.isRemote ? "remote" : "onsite")) === "remote" ? " (remote)" : " (on-site)"}
              </dd>
            </div>

            {salary && (
              <div className="job-detail-fact">
                <dt className="sr-only">Pay</dt>
                <dd className="font-semibold">{salary}</dd>
              </div>
            )}

            <div className="job-detail-fact">
              <Users className="h-4 w-4 text-bridge" aria-hidden />
              <dt className="sr-only">Experience</dt>
              <dd>
                {exp ?? "Not specified"}
                {job.minExperienceYears > 0 &&
                  ` · ${job.minExperienceYears}+ years`}
              </dd>
            </div>

            <div className="job-detail-fact">
              <GraduationCap
                className="h-4 w-4 text-bridge"
                aria-hidden
              />
              <dt className="sr-only">Education</dt>
              <dd>{edu ?? "Not specified"}</dd>
            </div>

            {job.deadline && (
              <div className="job-detail-fact">
                <Calendar className="h-4 w-4 text-bridge" aria-hidden />
                <dt className="sr-only">Deadline</dt>
                <dd>
                  Apply by{" "}
                  {new Date(job.deadline).toLocaleDateString("en-IN", {
                    dateStyle: "medium",
                  })}
                </dd>
              </div>
            )}
          </dl>

          <p className="job-detail-posted">
            Posted {timeAgo(job.publishedAt ?? job.createdAt)} ·{" "}
            {job.openings} opening{job.openings > 1 ? "s" : ""}
          </p>
        </div>

        <section className="job-detail-section mt-5">
          <p className="job-detail-kicker">The opportunity</p><h2>About the role</h2>

          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">
            {job.description}
          </p>

          {job.requirements && (
            <>
              <h2 className="mt-6">Requirements</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">
                {job.requirements}
              </p>
            </>
          )}

          {job.skills?.length > 0 && (
            <>
              <h2 className="mt-6">Skills you’ll use</h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {job.skills.map((skill) => (
                  <li
                    key={skill}
                    className="job-detail-skill"
                  >
                    {skill}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        {user?.role === "job_seeker" && job.status === "published" && !job.isBlocked && <div className="mt-5"><MatchPanel jobId={job._id} resumeId={resumeId} /></div>}
        {job.status === "published" && !job.isBlocked && <div className="mt-4"><SuspiciousReportAction targetType="job" targetId={job._id} /></div>}
      </div>

      <aside
        id="job-apply"
        aria-label="Apply"
        className="job-detail-aside space-y-4 lg:sticky lg:top-5 lg:self-start"
      >
        <ApplyPanel
          key={job._id}
          job={job}
          initial={viewer}
          onResumeChange={setResumeId}
        />
      </aside>
      </div>
      <button type="button" className="job-mobile-apply" onClick={() => document.getElementById("job-apply")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
        {viewer?.applied ? "View application status" : "Apply for this job"}
      </button>
    </main>
    </>
  );
}

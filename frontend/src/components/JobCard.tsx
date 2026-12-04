import { Link, useNavigate } from "react-router-dom";
import { BadgeCheck, Building2, Clock, MapPin } from "lucide-react";
import type { Job } from "@/types";
import { formatSalary, timeAgo, typeLabel } from "@/utils/format";

export default function JobCard({ job, variant = "default" }: { job: Job; variant?: "default" | "search" }) {
  const navigate = useNavigate();
  const salary = formatSalary(job.salary, job.type === "internship");

  return (
    <article
      onClick={() => navigate(`/jobs/${job._id}`)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          navigate(`/jobs/${job._id}`);
        }
      }}
      role="link"
      tabIndex={0}
      aria-label={`View details for ${job.title}`}
      className={`cursor-pointer rounded-lg border border-line dark:border-slate-800 bg-white dark:bg-slate-900/90 p-5 transition hover:border-bridge focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bridge text-ink dark:text-slate-100 shadow-xs${variant === "search" ? " job-listing-card--search" : ""}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-ink dark:text-slate-100">
            <Link
              to={`/jobs/${job._id}`}
              onClick={(e) => e.stopPropagation()}
              className="hover:text-bridge dark:hover:text-teal-300"
            >
              {job.title}
            </Link>
          </h2>

          <p className="mt-1 flex items-center gap-1 text-sm text-ink-soft dark:text-slate-400">
            <Building2 className="h-4 w-4" aria-hidden />

            {job.company?.slug ? (
              <Link
                to={`/companies/${job.company.slug}`}
                onClick={(e) => e.stopPropagation()}
                className="hover:underline"
              >
                {job.company.name}
              </Link>
            ) : (
              <span>{job.company?.name ?? "Company"}</span>
            )}
            {job.company?.isVerified && (
              <span className="ml-1 inline-flex items-center gap-1 font-medium text-bridge-dark dark:text-teal-300">
                <BadgeCheck className="h-4 w-4" aria-hidden />
                <span>Verified</span>
              </span>
            )}
          </p>
        </div>

        <span className="rounded-full bg-bridge-tint dark:bg-teal-950/60 px-3 py-1 text-xs font-semibold text-bridge-dark dark:text-teal-300">
          {typeLabel(job.type)}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft dark:text-slate-400">
        <span className="flex items-center gap-1">
          <MapPin className="h-4 w-4" aria-hidden />
          {job.location}
          {(job.workplaceType ?? (job.isRemote ? "remote" : undefined)) === "remote"
            ? " · Remote"
            : job.workplaceType === "hybrid"
              ? " · Hybrid"
              : ""}
        </span>

        {salary && <span>{salary}</span>}

        <span className="flex items-center gap-1">
          <Clock className="h-4 w-4" aria-hidden />
          {timeAgo(job.publishedAt ?? job.createdAt)}
        </span>
      </div>

      {job.skills.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Skills">
          {job.skills.slice(0, 6).map((skill) => (
            <li
              key={skill}
              className="rounded bg-paper dark:bg-slate-800 border border-line/40 dark:border-slate-700/60 px-2 py-1 text-xs font-medium text-ink dark:text-slate-300"
            >
              {skill}
            </li>
          ))}

          {job.skills.length > 6 && (
            <li className="px-1 py-1 text-xs text-ink-soft dark:text-slate-400">
              +{job.skills.length - 6} more
            </li>
          )}
        </ul>
      )}
    </article>
  );
}

export function CardSkeletons({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="animate-pulse rounded-lg border border-line dark:border-slate-800 bg-white dark:bg-slate-900/80 p-5"
        >
          <div className="h-5 w-1/2 rounded bg-paper dark:bg-slate-800" />
          <div className="mt-3 h-4 w-1/3 rounded bg-paper dark:bg-slate-800" />
          <div className="mt-4 h-4 w-2/3 rounded bg-paper dark:bg-slate-800" />
        </div>
      ))}
    </div>
  );
}

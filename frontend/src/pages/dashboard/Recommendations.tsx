import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Building2,
  CheckCircle2,
  MapPin,
  ArrowRight,
  RefreshCw,
  XCircle,
} from "lucide-react";

import { CardSkeletons } from "@/components/JobCard";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import {
  recommendationsRequest,
  type RecommendationOutcome,
} from "@/services/recommendationService";
import type { Recommendation } from "@/types";
import { timeAgo, typeLabel } from "@/utils/format";
import { scoreText } from "@/utils/match";

const TYPES = [
  { value: "", label: "Jobs and internships" },
  { value: "internship", label: "Internships" },
  { value: "full_time", label: "Full-time" },
  { value: "part_time", label: "Part-time" },
  { value: "contract", label: "Contract" },
];

function Card({ r }: { r: Recommendation }) {
  const j = r.job;

  return (
    <article className="candidate-recommendation__card rounded-lg border border-line bg-white hover:border-bridge">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <span className="candidate-recommendation__company-mark" aria-hidden="true">{j.company.name.trim().charAt(0).toUpperCase()}</span>
          <div className="min-w-0">
          <p className="candidate-recommendation__rank">Recommended #{r.rank} <span>{typeLabel(j.type)}</span></p>

          <h2 className="candidate-recommendation__title font-bold">
            <Link
              to={`/jobs/${j._id}`}
              className="hover:text-bridge"
            >
              {j.title}
            </Link>
          </h2>

          <p className="candidate-recommendation__meta mt-1 flex items-center gap-1 text-sm text-ink-soft">
            <Building2 className="h-4 w-4" aria-hidden />
            <Link
              to={`/companies/${j.company.slug}`}
              className="hover:underline"
            >
              {j.company.name}
            </Link>
          </p>

          <p className="candidate-recommendation__meta mt-1 flex items-center gap-1 text-sm text-ink-soft">
            <MapPin className="h-4 w-4" aria-hidden />
            {j.location}
            {j.workplaceType ? ` · ${j.workplaceType}` : j.isRemote ? " · Remote" : ""} · {timeAgo(j.publishedAt ?? j.createdAt)}
          </p>
          </div>
        </div>

        <div className="candidate-recommendation__score" aria-label={`Profile match ${r.matchScore} percent, ${r.verdict}`}>
          <p className={scoreText(r.matchScore)}>{r.matchScore}<span>%</span></p>
          <span>{r.verdict}</span>
          <div role="progressbar" aria-label="Profile match score" aria-valuemin={0} aria-valuemax={100} aria-valuenow={r.matchScore}><i style={{ width: `${Math.max(0, Math.min(100, r.matchScore))}%` }} /></div>
        </div>
      </div>

      {(r.matchingSkills.length > 0 || r.missingSkillDetails.length > 0) && <div className="candidate-recommendation__skills">
      {r.matchingSkills.length > 0 && (
        <div>
        <p className="candidate-recommendation__skills-label">Skills found in your profile</p>
        <ul
          className="candidate-recommendation__chips mt-1 flex flex-wrap gap-1"
          aria-label="Matching skills"
        >
          {r.matchingSkills.map((skill) => (
            <li
              key={skill}
              className="candidate-recommendation__chip flex items-center gap-1 rounded bg-bridge-tint px-2 py-0.5 text-xs font-semibold text-bridge-dark"
            >
              <CheckCircle2 className="h-3 w-3" aria-hidden />
              {skill}
            </li>
          ))}
        </ul>
        </div>
      )}

      {r.missingSkillDetails.length > 0 && (
        <div>
        <p className="candidate-recommendation__skills-label">Skills mentioned in this job</p>
        <ul
          className="candidate-recommendation__chips mt-1 flex flex-wrap gap-1"
          aria-label="Missing skills"
        >
          {r.missingSkillDetails.slice(0, 8).map((skill) => (
            <li
              key={skill.name}
              className={`candidate-recommendation__chip flex items-center gap-1 rounded px-2 py-0.5 text-xs font-semibold ${
                skill.priority === "high"
                  ? "bg-red-50 text-red-800"
                  : "bg-amber-50 text-amber-800"
              }`}
            >
              <XCircle className="h-3 w-3" aria-hidden />
              {skill.name}
            </li>
          ))}
        </ul>
        </div>
      )}
      </div>}

      {r.reasons.length > 0 && (
        <p className="candidate-recommendation__reason text-xs text-ink-soft">
          {r.reasons.join(" ")}
        </p>
      )}

      <div className="candidate-recommendation__footer border-t border-line">
        <Link to={`/jobs/${j._id}`} className="candidate-recommendation__apply btn-primary w-full sm:w-auto">
          View job &amp; apply
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </article>
  );
}

export default function Recommendations() {
  const [type, setType] = useState("");
  const [out, setOut] = useState<RecommendationOutcome | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;

    setOut(null);
    setRefreshing(true);

    recommendationsRequest({ type })
      .then((result) => {
        if (active) {
          setOut(result);
        }
      })
      .catch(() => {
        if (active) {
          setOut({
            kind: "error",
            message:
              "Unable to load recommendations. Please try again.",
          });
        }
      })
      .finally(() => {
        if (active) {
          setRefreshing(false);
        }
      });

    return () => {
      active = false;
    };
  }, [type, retryKey]);

  const handleRefresh = () => {
    setRetryKey((key) => key + 1);
  };

  return (
    <div className="candidate-tool candidate-tool--recommendations">
      <div className="candidate-tool__heading flex flex-wrap items-center justify-between gap-2">
        <div><p className="candidate-tool__eyebrow">Your next opportunity</p><h1 className="text-2xl font-extrabold">Recommended for you</h1><p className="mt-1 text-sm text-ink-soft">Explore live roles matched against the experience and skills in your profile.</p></div>

        <div className="flex gap-2">
          <label>
            <span className="sr-only">Type</span>
            <select
              className="input"
              value={type}
              onChange={(event) => setType(event.target.value)}
            >
              {TYPES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="btn-ghost"
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <RefreshCw
              className={`h-4 w-4 ${
                refreshing ? "animate-spin" : ""
              }`}
              aria-hidden
            />
            Refresh
          </button>
        </div>
      </div>

      <div className="candidate-recommendation__method"><span aria-hidden="true">i</span><p>Ranked from live jobs using your profile and, when available, your analysed resume. Match scores compare profile fit; they are not hiring probabilities.</p></div>

      {!out && <CardSkeletons count={3} />}

      {out?.kind === "needs_data" && (
        <EmptyState title="Nothing to recommend yet">
          {out.message}
          <div className="mt-2">
            <Link
              to="/dashboard/profile"
              className="text-bridge underline"
            >
              Edit profile
            </Link>
            {" · "}
            <Link
              to="/dashboard/resume"
              className="text-bridge underline"
            >
              Upload resume
            </Link>
          </div>
        </EmptyState>
      )}

      {out?.kind === "unavailable" && (
        <ErrorState
          message={out.message}
          onRetry={handleRefresh}
        />
      )}

      {out?.kind === "error" && (
        <ErrorState
          message={out.message}
          onRetry={handleRefresh}
        />
      )}

      {out?.kind === "ok" && (
        <>
          {out.data.stale && (
            <p
              role="status"
              className="rounded-md border border-signal bg-white px-4 py-3 text-sm"
            >
              {out.data.message}
            </p>
          )}

          {!out.data.resumeAnalyzed && (
            <p className="text-xs text-ink-soft">
              {out.data.resume
                ? "Your resume hasn't been analysed yet, so recommendations use your profile only."
                : "No resume on file: recommendations use your profile only. Upload one for better results."}
            </p>
          )}

          {out.data.recommendations.length === 0 ? (
            <EmptyState title="No open jobs to recommend right now">
              New jobs appear here as recruiters publish them.{" "}
              <Link className="text-bridge underline" to="/jobs">
                Browse all jobs
              </Link>
            </EmptyState>
          ) : (
            <div className="candidate-recommendation__list">
              <div className="candidate-recommendation__results"><strong>{out.data.recommendations.length}</strong><span>recommended roles</span>{out.data.truncated && <small>Ranked from the {out.data.poolSize} newest open jobs</small>}</div>
              {out.data.recommendations.map((recommendation) => (
                <Card
                  key={recommendation.job._id}
                  r={recommendation}
                />
              ))}
            </div>
          )}

          {out.data.truncated && (
            <p className="text-xs text-ink-soft">
              Ranked among the {out.data.poolSize} newest open
              jobs.
            </p>
          )}
        </>
      )}
    </div>
  );
}

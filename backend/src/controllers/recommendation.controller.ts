import { HydratedDocument, Types } from "mongoose";
import { z } from "zod";
import { AIRecommendation } from "../models/AIRecommendation";
import { Application } from "../models/Application";
import { IJob } from "../models/Job";
import { SavedJob } from "../models/SavedJob";
import { JOB_TYPES } from "../models/User";
import { loadCandidateResume } from "../services/matchService";
import { liveJobs, POOL_SIZE, rankPool } from "../services/jobPool";
import type { MlRecommendation } from "../services/mlService";
import { notify } from "../services/notifier";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { hasCandidateData } from "../utils/candidateProfile";

const NOTIFY_MIN_SCORE = 70;

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  type: z.enum(JOB_TYPES).optional(),
  minScore: z.coerce.number().int().min(0).max(100).default(0),
  resumeId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid resume id").optional(),
});

/** Live jobs the candidate has not applied to yet. */
async function candidatePool(
  type: string | undefined,
  appliedJobIds: Types.ObjectId[]
) {
  return liveJobs({ type, excludeJobIds: appliedJobIds });
}

const present = (
  job: HydratedDocument<IJob>,
  r: Pick<
    MlRecommendation,
    "matchScore" | "verdict" | "matchingSkills" | "missingSkills"
  > &
    Partial<MlRecommendation>,
  saved: Set<string>,
  rank: number
) => ({
  rank,
  job,
  matchScore: r.matchScore,
  verdict: r.verdict,
  matchingSkills: r.matchingSkills,
  missingSkills: r.missingSkills,
  missingSkillDetails: r.missingSkillDetails ?? [],
  reasons: r.reasons ?? [],
  saved: saved.has(String(job._id)),
});

/**
 * GET /api/recommendations[?limit&type&minScore&resumeId] (job seeker)
 * Content-based recommendations: live jobs from the database are ranked for this candidate by the ML service.
 * If the ML service can't answer, the last stored list is returned (marked stale) instead of an error, when there is one.
 */
export const myRecommendations = asyncHandler(async (req, res) => {
  const q = querySchema.parse(req.query);
  const user = req.user!;

  // Independent database operations run together.
  const [{ resume, analysis }, savedDocs, appliedJobIds] =
    await Promise.all([
      loadCandidateResume(user, q.resumeId),
      SavedJob.find({ user: user._id }).select("job").lean(),
      Application.find({ user: user._id }).distinct("job"),
    ]);

  if (!hasCandidateData(user, analysis)) {
    throw ApiError.badRequest(
      "Add skills to your profile or upload a resume to get recommendations.",
      { code: "NO_CANDIDATE_DATA" }
    );
  }

  const saved = new Set<string>(
    savedDocs.map((s) => String(s.job))
  );

  const pool = await candidatePool(q.type, appliedJobIds);

  const meta = {
    poolSize: pool.length,
    truncated: pool.length >= POOL_SIZE,
    resume: resume
      ? { id: String(resume._id), name: resume.originalName }
      : null,
    resumeAnalyzed: Boolean(analysis),
  };

  if (pool.length === 0) {
    return res.json({
      success: true,
      recommendations: [],
      stale: false,
      ...meta,
    });
  }

  const byId = new Map(pool.map((j) => [String(j._id), j]));

  // Fetch the previous recommendations while ML ranking is running.
  const previousPromise =
    !q.type && q.minScore === 0
      ? AIRecommendation.findOne({ user: user._id }).lean().exec()
      : Promise.resolve(null);

  try {
    const [out, previous] = await Promise.all([
      rankPool(user, analysis, pool, {
        topK: q.limit,
        minScore: q.minScore,
      }),
      previousPromise,
    ]);

    const items = out.items.filter((r) => byId.has(r.jobId));

    const recommendations = items.map((r, i) =>
      present(byId.get(r.jobId)!, r, saved, i + 1)
    );

    if (!q.type && q.minScore === 0) {
      // Store the unfiltered list for fallback and detect new strong matches.
      await AIRecommendation.findOneAndUpdate(
        { user: user._id },
        {
          $set: {
            resume: resume?._id,
            modelVersion: out.modelVersion,
            generatedAt: new Date(),
            items: items.map((r) => ({
              job: r.jobId,
              matchScore: r.matchScore,
              verdict: r.verdict,
              matchingSkills: r.matchingSkills,
              missingSkills: r.missingSkills,
            })),
          },
        },
        { upsert: true }
      );

      const seen = new Set(
        (previous?.items ?? []).map((i) => String(i.job))
      );

      const fresh =
        previous &&
        items.find(
          (r) =>
            r.matchScore >= NOTIFY_MIN_SCORE &&
            !seen.has(r.jobId)
        );

      if (fresh) {
        const job = byId.get(fresh.jobId)!;

        await notify(
          user._id,
          "recommended_job",
          "New job recommended for you",
          `${job.title} matches your profile (${fresh.matchScore}%).`,
          `/jobs/${job.id}`
        );
      }
    }

    res.json({
      success: true,
      recommendations,
      stale: false,
      modelVersion: out.modelVersion,
      ...meta,
    });
  } catch (err) {
    if (
      !(err instanceof ApiError) ||
      (err.statusCode !== 503 && err.statusCode !== 502)
    ) {
      throw err;
    }

    const cached =
      q.type || q.minScore ? null : await previousPromise;

    const live =
      cached?.items.filter((i) => byId.has(String(i.job))) ?? [];

    if (!cached || live.length === 0) {
      throw err;
    }

    const recommendations = live
      .slice(0, q.limit)
      .map((i, n) =>
        present(
          byId.get(String(i.job))!,
          {
            matchScore: i.matchScore,
            verdict: i.verdict ?? "",
            matchingSkills: i.matchingSkills,
            missingSkills: i.missingSkills,
          },
          saved,
          n + 1
        )
      );

    res.json({
      success: true,
      recommendations,
      stale: true,
      generatedAt: cached.generatedAt,
      message:
        "AI service temporarily unavailable. Showing your last recommendations.",
      ...meta,
    });
  }
});
import type { HydratedDocument } from "mongoose";
import { Application } from "../models/Application";
import type { IJob } from "../models/Job";
import type { IUser } from "../models/User";
import { ApiError } from "../utils/ApiError";
import { buildSkillGapPayload, dataGaps, hasCandidateData } from "../utils/candidateProfile";
import { findLiveJob, liveJobs, rankPool } from "./jobPool";
import { loadCandidateResume } from "./matchService";
import { MlRecommendation, SkillGap, skillGap } from "./mlService";

export const RECOMMENDED_TARGETS = 5; // "my best matches" = the top 5 recommended jobs
export const CATEGORY_TARGETS = 100; // "a role" = the newest 100 live jobs of that category

export type GapTargetKind = "job" | "category" | "recommended";
export interface GapJobBrief {
  id: string; title: string; type: string; location: string; isRemote: boolean; category: string;
  company: { name: string; slug?: string; logoUrl?: string } | null; matchScore?: number;
}
export interface GapAnalysis {
  kind: GapTargetKind; category?: string; jobs: GapJobBrief[]; gap: SkillGap | null;
  /** For the default target: the ranking behind `jobs` (same order), with matching and missing skills per job. */
  ranked?: MlRecommendation[];
  basis: { resume: { id: string; name: string } | null; resumeAnalyzed: boolean; notes: string[] };
}

export const briefJob = (j: HydratedDocument<IJob>, matchScore?: number): GapJobBrief => {
  const c = j.company as unknown as { name?: string; slug?: string; logoUrl?: string } | null;
  return {
    id: String(j._id), title: j.title, type: j.type, location: j.location, isRemote: j.isRemote, category: j.category,
    company: c?.name ? { name: c.name, slug: c.slug, logoUrl: c.logoUrl } : null, ...(matchScore === undefined ? {} : { matchScore }),
  };
};

/**
 * Compares the candidate with one job, with the live jobs of one category, or (default) with their best recommended jobs.
 * Throws 503 "AI service temporarily unavailable." when the ML service can't answer; 400 NO_CANDIDATE_DATA only for the default target,
 * which needs something to rank (a beginner can still ask what a given job or category needs).
 */
export async function analyseSkillGap(
  user: HydratedDocument<IUser>,
  target: { jobId?: string; category?: string },
  resumeId?: string,
  candidateData?: Awaited<ReturnType<typeof loadCandidateResume>>,
): Promise<GapAnalysis> {
  const { resume, analysis } = candidateData ?? await loadCandidateResume(user, resumeId);
  const basis = { resume: resume ? { id: String(resume._id), name: resume.originalName } : null, resumeAnalyzed: Boolean(analysis), notes: dataGaps(user, analysis, Boolean(resume)) };

  let kind: GapTargetKind;
  let jobs: HydratedDocument<IJob>[];
  const scores = new Map<string, number>();
  let ranked: MlRecommendation[] | undefined;
  if (target.jobId) {
    kind = "job";
    jobs = [await findLiveJob(target.jobId)];
  } else if (target.category) {
    kind = "category";
    jobs = await liveJobs({ category: target.category, limit: CATEGORY_TARGETS });
  } else {
    kind = "recommended";
    if (!hasCandidateData(user, analysis)) {
      throw ApiError.badRequest("Add skills to your profile or upload a resume to see the skills your best-matching jobs ask for.", { code: "NO_CANDIDATE_DATA" });
    }
    const applied = await Application.find({ user: user._id }).distinct("job");
    const pool = await liveJobs({ excludeJobIds: applied });
    const byId = new Map(pool.map((j) => [String(j._id), j]));
    ranked = pool.length ? (await rankPool(user, analysis, pool, { topK: RECOMMENDED_TARGETS, minScore: 0 })).items.filter((r) => byId.has(r.jobId)) : [];
    jobs = ranked.map((r) => byId.get(r.jobId)!);
    ranked.forEach((r) => scores.set(r.jobId, r.matchScore));
  }

  const base = { kind, ...(target.category ? { category: target.category } : {}), basis };
  if (jobs.length === 0) return { ...base, jobs: [], gap: null };
  const gap = await skillGap(buildSkillGapPayload(
    user, analysis,
    jobs.map((j) => ({ id: String(j._id), title: j.title, description: j.description, requirements: j.requirements, skills: j.skills }))
  ));
  return { ...base, jobs: jobs.map((j) => briefJob(j, scores.get(String(j._id)))), gap, ranked };
}

import { HydratedDocument, Types } from "mongoose";
import { Company } from "../models/Company";
import { IJob, Job } from "../models/Job";
import type { IUser } from "../models/User";
import { ApiError } from "../utils/ApiError";
import { buildRecommendPayload, AnalysisLike } from "../utils/candidateProfile";
import { MlRecommendation, recommendJobs } from "./mlService";

export const POOL_SIZE = 300; // newest live jobs sent to the ML service per ranking request
const populateCompany = { path: "company", select: "name slug logoUrl location industry website isVerified" };
type PooledJob = HydratedDocument<IJob>;
const companyId = (j: PooledJob) => (j.company as unknown as { _id: Types.ObjectId })._id;

/** Published, unblocked, unexpired jobs of unblocked companies, newest first, with the company populated. */
export async function liveJobs(opts: { type?: string; category?: string; excludeJobIds?: Types.ObjectId[]; limit?: number } = {}): Promise<PooledJob[]> {
  const filter: Record<string, unknown> = {
    status: "published", isBlocked: { $ne: true },
    $or: [{ deadline: { $exists: false } }, { deadline: null }, { deadline: { $gt: new Date() } }],
  };
  if (opts.excludeJobIds?.length) filter._id = { $nin: opts.excludeJobIds };
  if (opts.type) filter.type = opts.type;
  if (opts.category) filter.category = opts.category;
  const jobs = await Job.find(filter).sort({ publishedAt: -1, _id: -1 }).limit(opts.limit ?? POOL_SIZE).populate(populateCompany);
  const blocked = new Set((await Company.find({ _id: { $in: jobs.map(companyId) }, isBlocked: true }).select("_id").lean()).map((c) => String(c._id)));
  return jobs.filter((j) => !blocked.has(String(companyId(j))));
}

/** One job that a job seeker may look at (published, not blocked, company not blocked). 404 otherwise, same as the match endpoint. */
export async function findLiveJob(id: string): Promise<PooledJob> {
  if (!Types.ObjectId.isValid(id)) throw ApiError.notFound("Job not found.");
  const job = await Job.findById(id).populate(populateCompany);
  const company = job ? await Company.findById(companyId(job)).select("isBlocked") : null;
  if (!job || !company || job.status !== "published" || job.isBlocked || company.isBlocked) throw ApiError.notFound("Job not found.");
  return job;
}

/** Ranks a pool of jobs for a candidate through the ML service (content-based recommender). */
export async function rankPool(user: HydratedDocument<IUser>, analysis: (AnalysisLike & { category?: { top?: { label: unknown; probability: unknown }[] } }) | null, pool: PooledJob[], opts: { topK: number; minScore: number }): Promise<{ items: MlRecommendation[]; modelVersion?: string }> {
  return recommendJobs(buildRecommendPayload(
    user, analysis,
    pool.map((j) => ({ id: String(j._id), title: j.title, description: j.description, requirements: j.requirements, skills: j.skills, category: j.category, type: j.type, location: j.location, isRemote: j.isRemote, experienceLevel: j.experienceLevel, minExperienceYears: j.minExperienceYears, educationLevel: j.educationLevel })),
    { categories: (analysis?.category?.top ?? []).map((t) => ({ label: String(t.label), probability: Number(t.probability) })), topK: opts.topK, minScore: opts.minScore }
  ));
}

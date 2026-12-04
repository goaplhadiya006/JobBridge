import { HydratedDocument, Types } from "mongoose";
import crypto from "node:crypto";
import { env } from "../config/env";
import { Company } from "../models/Company";
import { Job } from "../models/Job";
import type { IJob } from "../models/Job";
import { ResumeJobMatch } from "../models/ResumeJobMatch";
import { hasCandidateData } from "../utils/candidateProfile";
import { applicationMatchFields } from "../services/matchService";
import { matchCandidateToJob, prepareCandidateMatch } from "../services/matchService";
import { matchJob } from "../services/mlService";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { resumeJobMatchBodySchema, resumeJobMatchQuerySchema } from "../validators/resumeJobMatch.validators";

function matchInputFingerprint(payload: unknown): string {
  const serialized = JSON.stringify(payload);
  return crypto.createHmac("sha256", env.JWT_SECRET)
    .update("resume-job-match:v1\0")
    .update(serialized ?? "")
    .digest("hex");
}

/**
 * GET /api/jobs/:id/match[?resumeId=...]  (job seeker)
 * "Your match" for a job the candidate is looking at, computed live by the ML service from their current profile and analysed resume.
 */
export const jobMatch = asyncHandler(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.notFound("Job not found.");
  const resumeId = typeof req.query.resumeId === "string" && req.query.resumeId ? req.query.resumeId : undefined;
  if (resumeId && !Types.ObjectId.isValid(resumeId)) throw ApiError.badRequest("Invalid resume id.");

  const job = await Job.findById(req.params.id);
  const company = job ? await Company.findById(job.company).select("isBlocked") : null;
  if (!job || !company || job.status !== "published" || job.isBlocked || company.isBlocked) throw ApiError.notFound("Job not found.");

  const { match, basis } = await matchCandidateToJob(req.user!, job, resumeId);
  res.json({ success: true, match, basis });
});

function assertPublicJob(job: HydratedDocument<IJob> | null, company: { isBlocked?: boolean } | null): asserts job is HydratedDocument<IJob> {
  if (!job || !company || company.isBlocked || job.status !== "published" || job.isBlocked || (job.deadline && job.deadline <= new Date())) {
    throw ApiError.notFound("Job not found.");
  }
}

function publicResult(record: {
  resume: Types.ObjectId;
  matchScore: number;
  matchingSkills: string[];
  missingSkills: string[];
  matchDetails: { verdict: string; textSimilarity: number; experienceMatch?: string; educationMatch?: string; components: Record<string, { score?: number; weight: number; effectiveWeight: number; label?: string }>; missingSkillDetails: { name: string; category: string; priority: "high" | "medium" }[]; explanations: string[]; basis: { resumeAnalyzed: boolean; notes: string[] }; modelVersion?: string; computedAt: Date };
  updatedAt: Date;
}, resumeName: string, stale: boolean) {
  const details = record.matchDetails;
  const names = ["text", "skills", "experience", "education", "preferences"] as const;
  const components = Object.fromEntries(names.map((name) => {
    const component = details.components[name];
    return [name, { score: component?.score ?? null, weight: component?.weight ?? 0, effectiveWeight: component?.effectiveWeight ?? 0, label: component?.label ?? null }];
  }));
  return {
    match: {
      matchScore: record.matchScore,
      verdict: details.verdict,
      textSimilarity: details.textSimilarity,
      matchingSkills: record.matchingSkills,
      missingSkills: record.missingSkills,
      missingSkillDetails: details.missingSkillDetails,
      experienceMatch: details.experienceMatch ?? null,
      educationMatch: details.educationMatch ?? null,
      components,
      explanations: details.explanations,
      modelVersion: details.modelVersion,
    },
    basis: { resume: { id: String(record.resume), name: resumeName }, ...details.basis },
    stale,
    computedAt: details.computedAt,
    updatedAt: record.updatedAt,
  };
}

/** GET /api/jobs/:id/resume-match?resumeId=... loads the candidate's saved result and detects changed inputs. */
export const savedResumeJobMatch = asyncHandler(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.notFound("Job not found.");
  const query = resumeJobMatchQuerySchema.safeParse({ resumeId: req.query.resumeId });
  if (!query.success) throw ApiError.badRequest("Invalid resume id.");
  const job = await Job.findById(req.params.id);
  const company = job ? await Company.findById(job.company).select("isBlocked") : null;
  assertPublicJob(job, company);

  const { resume, payload } = await prepareCandidateMatch(req.user!, job, query.data.resumeId);
  if (!resume) return res.json({ success: true, result: null });
  const inputHash = matchInputFingerprint(payload);
  const record = await ResumeJobMatch.findOne({ user: req.user!._id, resume: resume._id, job: job._id }).select("+inputHash").lean();
  return res.json({
    success: true,
    result: record ? publicResult(record, resume.originalName, record.inputHash !== inputHash) : null,
  });
});

/** POST /api/jobs/:id/resume-match analyzes the selected owned resume, scores it against the live job, and upserts one private result. */
export const createResumeJobMatch = asyncHandler(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.notFound("Job not found.");
  const body = resumeJobMatchBodySchema.safeParse(req.body);
  if (!body.success) throw ApiError.badRequest("Choose a valid resume to match.");
  const job = await Job.findById(req.params.id);
  const company = job ? await Company.findById(job.company).select("isBlocked") : null;
  assertPublicJob(job, company);

  const { resume, analysis, payload, basis } = await prepareCandidateMatch(req.user!, job, body.data.resumeId);
  if (!resume) throw ApiError.notFound("Resume not found.");
  if (!analysis) throw new ApiError(409, "Analyze this resume before matching it to a job.", { code: "RESUME_NOT_ANALYZED" });
  if (!hasCandidateData(req.user!, analysis)) throw ApiError.badRequest("This resume does not contain enough readable information to match.", { code: "NO_CANDIDATE_DATA" });

  const match = await matchJob(payload);
  const inputHash = matchInputFingerprint(payload);
  const fields = applicationMatchFields(match, basis);
  const filter = { user: req.user!._id, resume: resume._id, job: job._id };
  let record;
  try {
    record = await ResumeJobMatch.findOneAndUpdate(filter, {
      $set: { inputHash, matchScore: fields.matchScore, matchingSkills: fields.matchingSkills, missingSkills: fields.missingSkills, matchDetails: fields.matchDetails },
    }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });
  } catch (error) {
    // Two refresh clicks can race to create the same tuple; the unique index remains the final guard.
    if (!error || typeof error !== "object" || (error as { code?: number }).code !== 11000) throw error;
    record = await ResumeJobMatch.findOneAndUpdate(filter, {
      $set: { inputHash, matchScore: fields.matchScore, matchingSkills: fields.matchingSkills, missingSkills: fields.missingSkills, matchDetails: fields.matchDetails },
    }, { new: true, runValidators: true });
  }
  if (!record) throw new ApiError(500, "The match result could not be saved.");
  res.status(200).json({ success: true, result: publicResult(record, resume.originalName, false) });
});

import { z } from "zod";
import { JOB_CATEGORIES } from "../models/Job";
import { analyseSkillGap } from "../services/skillGapService";
import { asyncHandler } from "../utils/asyncHandler";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
const querySchema = z.object({
  jobId: objectId.optional(),
  category: z.enum(JOB_CATEGORIES).optional(),
  resumeId: objectId.optional(),
}).refine((q) => !(q.jobId && q.category), { message: "Choose either a job or a category, not both." });

/**
 * GET /api/skill-gap[?jobId | ?category][&resumeId]   (job seeker)
 * "Skills you are missing": the candidate's skills against one job, a job category, or (default) their best recommended jobs.
 * Everything is computed by the ML service from live database jobs; the response also lists the jobs that were compared.
 */
export const mySkillGap = asyncHandler(async (req, res) => {
  const q = querySchema.parse(req.query);
  const result = await analyseSkillGap(req.user!, { jobId: q.jobId, category: q.category }, q.resumeId);
  const message = result.jobs.length === 0
    ? result.kind === "category" ? `There are no open ${q.category} jobs to compare with right now.` : "There are no open jobs to compare with right now."
    : undefined;
  res.json({ success: true, target: { kind: result.kind, category: result.category, count: result.jobs.length, jobs: result.jobs }, gap: result.gap, basis: result.basis, ...(message ? { message } : {}) });
});

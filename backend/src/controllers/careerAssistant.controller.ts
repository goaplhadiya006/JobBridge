import { AIRecommendation } from "../models/AIRecommendation";
import { Job } from "../models/Job";
import { liveJobs, POOL_SIZE } from "../services/jobPool";
import { loadCandidateResume } from "../services/matchService";
import { analyseSkillGap, briefJob } from "../services/skillGapService";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { hasCandidateData } from "../utils/candidateProfile";
import { generateCareerGuidance } from "../services/openai.service";
import { careerGuidanceSchema } from "../validators/careerAssistant.validators";

const TOP = 5;
const unavailable = (e: unknown) => e instanceof ApiError && (e.statusCode === 503 || e.statusCode === 502);

/**
 * GET /api/career-assistant   (job seeker)
 * The "AI Career Assistant" summary. The resume score, strengths and predicted career come from the saved resume analysis (no ML call needed).
 * The best job, its match and the missing skills are computed live by the ML service from the open jobs; when the ML service is down they
 * fall back to the last stored recommendation list (marked stale), or are left out with a message when there is none.
 */
export const careerAssistant = asyncHandler(async (req, res) => {
  const user = req.user!;
  const { resume, analysis } = await loadCandidateResume(user);
  if (!hasCandidateData(user, analysis)) {
    throw ApiError.badRequest("Add skills to your profile or upload a resume to use the AI Career Assistant.", { code: "NO_CANDIDATE_DATA" });
  }

  const resumeCard = analysis && resume ? {
    id: String(resume._id), name: resume.originalName, score: analysis.overallScore, breakdown: analysis.breakdown,
    strengths: analysis.strengths.slice(0, 3), weaknesses: analysis.weaknesses.slice(0, 3), suggestions: analysis.suggestions.slice(0, 4),
  } : null;
  const cat = analysis?.category;
  const topCareer = cat ? { label: cat.predicted, confidence: cat.confidence, lowConfidence: cat.lowConfidence } : null;
  const openFilter = { status: "published", isBlocked: false, $or: [{ deadline: { $exists: false } }, { deadline: null }, { deadline: { $gt: new Date() } }] };
  const careerPaths = await Promise.all((cat?.top ?? []).slice(0, 3).map(async (t) => ({
    label: t.label, probability: t.probability, openJobs: await Job.countDocuments({ ...openFilter, category: t.label }),
  })));

  let ai: { available: boolean; stale: boolean; message?: string } = { available: true, stale: false };
  let recommendedJob: unknown = null;
  let skillGap: unknown = null;
  let missingSkills: string[] = [];
  let recommendedSkills: string[] = [];
  let notes: string[] = [];

  try {
    const r = await analyseSkillGap(user, {}, undefined, { resume, analysis });
    notes = r.basis.notes;
    if (r.jobs.length && r.ranked?.length) {
      const top = r.ranked[0];
      recommendedJob = { job: r.jobs[0], matchScore: top.matchScore, verdict: top.verdict, matchingSkills: top.matchingSkills, missingSkills: top.missingSkills };
    }
    if (r.gap) {
      skillGap = { coverage: r.gap.coverage, summary: r.gap.summary, targetJobs: r.gap.targetJobs };
      missingSkills = r.gap.missing.slice(0, TOP).map((m) => m.name);
      recommendedSkills = r.gap.recommendedToLearn.slice(0, TOP).map((m) => m.name);
    } else {
      ai = { available: true, stale: false, message: "There are no open jobs to compare with right now." };
    }
  } catch (err) {
    if (!unavailable(err)) throw err;
    const cached = await AIRecommendation.findOne({ user: user._id }).lean();
    const pool = cached ? await liveJobs({ limit: POOL_SIZE }) : [];
    const byId = new Map(pool.map((j) => [String(j._id), j]));
    const live = (cached?.items ?? []).filter((i) => byId.has(String(i.job)));
    ai = { available: false, stale: live.length > 0, message: live.length ? "AI service temporarily unavailable. Showing your last recommendations." : "AI service temporarily unavailable." };
    if (live.length) {
      const top = live[0];
      recommendedJob = { job: briefJob(byId.get(String(top.job))!, top.matchScore), matchScore: top.matchScore, verdict: top.verdict, matchingSkills: top.matchingSkills, missingSkills: top.missingSkills };
      // most frequent missing skills over the stored top jobs (a simple count, no ML involved)
      const count = new Map<string, number>();
      for (const i of live.slice(0, TOP)) for (const m of i.missingSkills) count.set(m, (count.get(m) ?? 0) + 1);
      missingSkills = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, TOP).map(([n]) => n);
      recommendedSkills = missingSkills;
    }
  }

  res.json({ success: true, resume: resumeCard, topCareer, careerPaths, ai, recommendedJob, skillGap, missingSkills, recommendedSkills, notes });
});

/** POST /api/career-assistant/guidance (job seeker). Uses structured profile/resume facts, never the uploaded PDF or contact fields. */
export const careerAssistantGuidance = asyncHandler(async (req, res) => {
  const request = careerGuidanceSchema.parse(req.body);
  const user = req.user!;
  const { analysis } = await loadCandidateResume(user);
  const guidance = await generateCareerGuidance(user, request, analysis);
  res.json({ success: true, guidance });
});

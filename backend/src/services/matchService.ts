import type { HydratedDocument, Types } from "mongoose";
import { IJob } from "../models/Job";
import { Resume } from "../models/Resume";
import type { IResume } from "../models/Resume";
import { ResumeAnalysis } from "../models/ResumeAnalysis";
import type { IUser } from "../models/User";
import { ApiError } from "../utils/ApiError";
import { buildMatchPayload, dataGaps, hasCandidateData } from "../utils/candidateProfile";
import { JobMatch, MatchComponent, matchJob } from "./mlService";

export interface MatchBasis {
  resume: { id: string; name: string } | null;
  resumeAnalyzed: boolean;
  /** Plain-language notes about what the score could not use (no resume analysed, no experience on file, ...). */
  notes: string[];
}

/**
 * Scores one candidate against one job through the ML service.
 * Which resume: `resumeId` (must be the candidate's own) or else the primary one. Without an analysed resume, the profile alone is used.
 * Throws ApiError 503 "AI service temporarily unavailable." when the ML service can't answer; 400 when there is nothing to score.
 */
/** The resume to use (the chosen one, which must be the candidate's own, else the primary) and its saved analysis, if any. */
export async function loadCandidateResume(user: HydratedDocument<IUser>, resumeId?: Types.ObjectId | string) {
  const resume = resumeId
    ? await Resume.findOne({ _id: resumeId, user: user._id }).select("originalName")
    : await Resume.findOne({ user: user._id, isPrimary: true }).select("originalName");
  if (resumeId && !resume) throw ApiError.notFound("The selected resume was not found.");
  const analysis = resume ? await ResumeAnalysis.findOne({ resume: resume._id, user: user._id }).lean() : null;
  return { resume, analysis };
}

export async function matchCandidateToJob(
  user: HydratedDocument<IUser>,
  job: Pick<IJob, "title" | "description" | "requirements" | "skills" | "type" | "location" | "isRemote" | "experienceLevel" | "minExperienceYears" | "educationLevel">,
  resumeId?: Types.ObjectId | string,
  loadedResume?: HydratedDocument<IResume> | null
): Promise<{ match: JobMatch; basis: MatchBasis }> {
  const { payload, basis, analysis } = await prepareCandidateMatch(user, job, resumeId, loadedResume);

  if (!hasCandidateData(user, analysis)) {
    throw ApiError.badRequest("Add skills to your profile or upload a resume to see how well you match.", { code: "NO_CANDIDATE_DATA" });
  }
  const match = await matchJob(payload);
  return { match, basis };
}

/** Builds the exact input and explanation basis used by both live and saved resume-to-job matches. */
export async function prepareCandidateMatch(
  user: HydratedDocument<IUser>,
  job: Pick<IJob, "title" | "description" | "requirements" | "skills" | "type" | "location" | "isRemote" | "experienceLevel" | "minExperienceYears" | "educationLevel">,
  resumeId?: Types.ObjectId | string,
  loadedResume?: HydratedDocument<IResume> | null
) {
  const { resume, analysis } = loadedResume === undefined
    ? await loadCandidateResume(user, resumeId)
    : { resume: loadedResume, analysis: loadedResume ? await ResumeAnalysis.findOne({ resume: loadedResume._id, user: user._id }).lean() : null };
  const payload = buildMatchPayload(user, analysis, job);
  const basis: MatchBasis = {
    resume: resume ? { id: String(resume._id), name: resume.originalName } : null,
    resumeAnalyzed: Boolean(analysis),
    notes: dataGaps(user, analysis, Boolean(resume)),
  };
  return { payload, basis, resume, analysis };
}

/** The fields stored on an Application from a match result. */
export function applicationMatchFields(match: JobMatch, basis: MatchBasis) {
  const comp = (c: MatchComponent) => ({ score: c.score ?? undefined, weight: c.weight, effectiveWeight: c.effectiveWeight, label: c.label ?? undefined });
  const m = match.components;
  return {
    matchScore: match.matchScore,
    matchingSkills: match.matchingSkills,
    missingSkills: match.missingSkills,
    matchDetails: {
      verdict: match.verdict,
      textSimilarity: match.textSimilarity,
      experienceMatch: match.experienceMatch ?? undefined,
      educationMatch: match.educationMatch ?? undefined,
      components: { text: comp(m.text), skills: comp(m.skills), experience: comp(m.experience), education: comp(m.education), preferences: comp(m.preferences) },
      missingSkillDetails: match.missingSkillDetails,
      explanations: match.explanations,
      basis: { resumeAnalyzed: basis.resumeAnalyzed, notes: basis.notes },
      modelVersion: match.modelVersion,
      computedAt: new Date(),
    },
  };
}

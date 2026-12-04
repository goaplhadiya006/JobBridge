import type { ApplicationStatus, IMatchDetails } from "../models/Application";

export interface RankingCriterion {
  score: number | null;
  weight: number;
  label?: string;
}

export interface RankingInput {
  _id: unknown;
  status: ApplicationStatus;
  createdAt: Date | string;
  matchingSkills?: string[];
  missingSkills?: string[];
  profileSkills?: string[];
  requiredSkills?: string[];
  matchDetails?: IMatchDetails;
  storedCriteriaCurrent?: boolean;
}

/**
 * Builds a recruiter-safe, criteria-only ranking. Skills are compared from the
 * candidate's explicitly listed profile skills; experience and qualification
 * use the saved structured AI components. Free text, names, photos, employer or
 * school names, locations, and preference components never enter this score.
 */
export function candidateRanking(input: RankingInput, rank: number) {
  const components = input.matchDetails?.components;
  const required = [...new Set((input.requiredSkills ?? []).map((skill) => skill.trim()).filter(Boolean))];
  const profile = [...new Set((input.profileSkills ?? []).map((skill) => skill.trim()).filter(Boolean))];
  const normalized = new Set(profile.map((skill) => skill.toLocaleLowerCase()));
  const matchingSkills = required.filter((skill) => normalized.has(skill.toLocaleLowerCase()));
  const missingSkills = profile.length ? required.filter((skill) => !normalized.has(skill.toLocaleLowerCase())) : [];
  const criteria = {
    skills: { score: required.length && profile.length ? Math.round((matchingSkills.length / required.length) * 100) : null, weight: 0.5 },
    experience: { score: input.storedCriteriaCurrent === false ? null : components?.experience?.score ?? null, weight: 0.3, label: input.storedCriteriaCurrent === false ? undefined : components?.experience?.label },
    qualifications: { score: input.storedCriteriaCurrent === false ? null : components?.education?.score ?? null, weight: 0.2, label: input.storedCriteriaCurrent === false ? undefined : components?.education?.label },
  } satisfies Record<string, RankingCriterion>;
  const available = Object.values(criteria).filter((criterion) => criterion.score !== null);
  const totalWeight = available.reduce((sum, criterion) => sum + criterion.weight, 0);
  const score = available.length
    ? Math.round(available.reduce((sum, criterion) => sum + (criterion.score ?? 0) * criterion.weight, 0) / totalWeight)
    : null;
  const uncertainty: string[] = [];
  if (required.length === 0) uncertainty.push("No explicit skills are listed for this job.");
  else if (profile.length === 0) uncertainty.push("No profile skills are available, so skill fit is not scored.");
  if (!criteria.experience.score && criteria.experience.score !== 0) uncertainty.push("Relevant experience comparison is unavailable.");
  if (!criteria.qualifications.score && criteria.qualifications.score !== 0) uncertainty.push("Qualification comparison is unavailable.");
  if (!input.matchDetails) uncertainty.push("No structured AI experience or qualification comparison was stored for this application.");
  else {
    uncertainty.push("Profile skills reflect the current profile; saved experience and qualification comparisons reflect application-time data.");
    if (input.storedCriteriaCurrent === false) uncertainty.push("Job criteria changed after the saved comparison; experience and qualification scores are omitted as potentially stale.");
  }

  const matchedRequirements = matchingSkills.map((skill) => `Skill: ${skill}`);
  const missingRequirements = missingSkills.map((skill) => `Skill: ${skill}`);
  if (criteria.experience.score !== null && criteria.experience.label) matchedRequirements.push(`Experience: ${criteria.experience.label}`);
  if (criteria.qualifications.score !== null && criteria.qualifications.label) matchedRequirements.push(`Qualification: ${criteria.qualifications.label}`);
  if (criteria.experience.score !== null && criteria.experience.score < 50) missingRequirements.push("Relevant experience criteria need recruiter review.");
  if (criteria.qualifications.score !== null && criteria.qualifications.score < 50) missingRequirements.push("Qualification criteria need recruiter review.");

  return {
    applicationId: String(input._id), rank, status: input.status, createdAt: input.createdAt,
    score, criteria, matchedRequirements, missingRequirements, uncertainty,
    matchingSkills, missingSkills,
    criteriaCoverage: available.length === 3 ? "All three criteria available" : available.length > 0 ? `${available.length} of 3 criteria available` : "Insufficient comparison data",
  };
}

export function compareCandidateRankings(
  left: ReturnType<typeof candidateRanking>,
  right: ReturnType<typeof candidateRanking>,
  sort: "fit" | "recent" = "fit",
) {
  if (left.score === null && right.score !== null) return 1;
  if (left.score !== null && right.score === null) return -1;
  if (sort === "recent") return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
  return (right.score ?? -1) - (left.score ?? -1) || new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
}

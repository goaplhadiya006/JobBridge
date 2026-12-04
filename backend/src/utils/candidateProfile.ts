
/**
 * Pure functions that transform JobBridge candidate data into ML-service
 * request payloads. No database or network dependencies.
 */

export type EducationLevel = "diploma" | "bachelors" | "masters" | "phd";

const LEVEL_ORDER: EducationLevel[] = [
  "diploma",
  "bachelors",
  "masters",
  "phd",
];

const MAX_TEXT = 30000;
const MAX_JOB_TEXT = 30000;
const MAX_SKILL_LENGTH = 60;
const MAX_SKILLS = 200;
const JOB_TYPES = new Set(["full_time", "part_time", "contract", "internship"]);
const EXPERIENCE_LEVELS = new Set(["fresher", "junior", "mid", "senior"]);

const cleanText = (value?: string | null, maxLength = MAX_TEXT): string =>
  typeof value === "string" ? value.trim().slice(0, maxLength) : "";

function normalizeJobType(value?: string | null): string | null {
  const normalized = cleanText(value, 50).toLowerCase().replace(/[ -]+/g, "_");
  const aliases: Record<string, string> = { fulltime: "full_time", parttime: "part_time", permanent: "full_time", temporary: "contract", freelance: "contract", intern: "internship" };
  const canonical = aliases[normalized] ?? normalized;
  return JOB_TYPES.has(canonical) ? canonical : null;
}

function normalizeExperienceLevel(value?: string | null): string | null {
  const normalized = cleanText(value, 50).toLowerCase().replace(/[ -]+/g, "_");
  const aliases: Record<string, string> = { entry: "fresher", entry_level: "fresher", graduate: "fresher", experienced: "mid", intermediate: "mid", mid_level: "mid", senior_level: "senior" };
  const canonical = aliases[normalized] ?? normalized;
  return EXPERIENCE_LEVELS.has(canonical) ? canonical : null;
}

const dedupe = (items: string[]): string[] => {
  const seen = new Set<string>();

  return items
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(
      (item) =>
        item.length > 0 &&
        !seen.has(item.toLowerCase()) &&
        Boolean(seen.add(item.toLowerCase()))
    );
};

/** Map common degree names to a normalized education level. */
export function educationLevelFromDegree(
  text?: string | null
): EducationLevel | undefined {
  if (!text) return undefined;

  const normalized = ` ${text
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/[^a-z0-9+ ]+/g, " ")} `;

  if (/\b(phd|doctorate|doctoral|dphil)\b/.test(normalized)) {
    return "phd";
  }

  if (
    /\b(mtech|me|msc|mca|mba|mcom|ma|mphil|pgdm|master|masters|postgraduate|post graduate|mdes|march|llm)\b/.test(
      normalized
    )
  ) {
    return "masters";
  }

  if (
    /\b(btech|be|bsc|bca|bba|bcom|ba|bdes|barch|llb|bachelor|bachelors|undergraduate|graduate)\b/.test(
      normalized
    )
  ) {
    return "bachelors";
  }

  if (/\b(diploma|polytechnic|pgdca)\b/.test(normalized)) {
    return "diploma";
  }

  return undefined;
}

export function highestEducationLevel(
  levels: (string | undefined | null)[]
): EducationLevel | undefined {
  let best = -1;

  for (const level of levels) {
    const index = LEVEL_ORDER.indexOf(level as EducationLevel);

    if (index > best) best = index;
  }

  return best >= 0 ? LEVEL_ORDER[best] : undefined;
}

const parseMonth = (value?: string | null): number | undefined => {
  const match = /^(\d{4})-(\d{1,2})$/.exec((value ?? "").trim());

  if (!match) return undefined;

  const month = Number(match[2]);

  return month >= 1 && month <= 12
    ? Number(match[1]) * 12 + month - 1
    : undefined;
};

/** Calculate total experience, merging overlapping employment periods. */
export function yearsFromExperience(
  entries: { startDate?: string | null; endDate?: string | null }[],
  now: Date = new Date()
): number | undefined {
  const nowMonth = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const spans: [number, number][] = [];

  for (const entry of entries) {
    const start = parseMonth(entry.startDate);

    if (start === undefined || start > nowMonth) continue;

    const end = entry.endDate?.trim()
      ? parseMonth(entry.endDate)
      : nowMonth;

    if (end === undefined || end < start) continue;

    spans.push([start, Math.min(end, nowMonth) + 1]);
  }

  if (spans.length === 0) return undefined;

  spans.sort((a, b) => a[0] - b[0]);

  let months = 0;
  let [currentStart, currentEnd] = spans[0];

  for (const [start, end] of spans.slice(1)) {
    if (start <= currentEnd) {
      currentEnd = Math.max(currentEnd, end);
    } else {
      months += currentEnd - currentStart;
      currentStart = start;
      currentEnd = end;
    }
  }

  months += currentEnd - currentStart;

  return Math.min(60, Math.round((months / 12) * 10) / 10);
}

export interface ProfileLike {
  headline?: string;
  bio?: string;
  location?: string;
  skills?: string[];
  education?: {
    institution?: string;
    degree?: string;
    fieldOfStudy?: string;
  }[];
  experience?: {
    company?: string;
    title?: string;
    startDate?: string;
    endDate?: string;
    description?: string;
  }[];
  preferences?: {
    jobTypes?: string[];
    locations?: string[];
  };
}

export interface AnalysisLike {
  skills?: { name: string }[];
  education?: {
    highestLevel?: string;
    entries?: { degree?: string; level?: string; field?: string }[];
  };
  experience?: {
    totalYears?: number;
    entries?: { text?: string }[];
  };
  projects?: { title?: string; technologies?: string[] }[];
  certifications?: string[];
}

export interface JobLike {
  title: string;
  description: string;
  requirements?: string;
  skills?: string[];
  type: string;
  location: string;
  isRemote: boolean;
  experienceLevel: string;
  minExperienceYears: number;
  educationLevel: string;
}

export function candidateSkills(
  profile: ProfileLike,
  analysis?: AnalysisLike | null
): string[] {
  const profileSkills = Array.isArray(profile.skills) ? profile.skills : [];
  const analysisSkills = Array.isArray(analysis?.skills)
    ? analysis.skills.map((skill) => skill?.name ?? "")
    : [];

  return dedupe([...profileSkills, ...analysisSkills])
    .map((skill) => skill.slice(0, MAX_SKILL_LENGTH))
    .slice(0, MAX_SKILLS);
}

export function candidateYears(
  profile: ProfileLike,
  analysis?: AnalysisLike | null,
  now?: Date
): number | undefined {
  const profileYears = yearsFromExperience(profile.experience ?? [], now);
  const rawAnalysisYears = analysis?.experience?.totalYears;

  const resumeYears =
    typeof rawAnalysisYears === "number" &&
    Number.isFinite(rawAnalysisYears) &&
    rawAnalysisYears >= 0
      ? Math.min(60, rawAnalysisYears)
      : undefined;

  if (profileYears === undefined) return resumeYears;
  if (resumeYears === undefined) return profileYears;

  return Math.max(profileYears, resumeYears);
}

export function candidateEducation(
  profile: ProfileLike,
  analysis?: AnalysisLike | null
): EducationLevel | undefined {
  return highestEducationLevel([
    ...(profile.education ?? []).map((education) =>
      educationLevelFromDegree(
        `${education.degree ?? ""} ${education.fieldOfStudy ?? ""}`
      )
    ),
    analysis?.education?.highestLevel,
    ...(analysis?.education?.entries ?? []).map((entry) => entry.level),
  ]);
}

export function buildProfileText(
  profile: ProfileLike,
  analysis?: AnalysisLike | null
): string {
  const parts: string[] = [];

  const headline = cleanText(profile.headline, 1000);
  const bio = cleanText(profile.bio, 5000);

  if (headline) parts.push(headline);
  if (bio) parts.push(bio);

  const skills = candidateSkills(profile, analysis);

  if (skills.length > 0) {
    parts.push(`Skills: ${skills.join(", ")}`);
  }

  for (const experience of profile.experience ?? []) {
    const text = [
      cleanText(experience.title, 300),
      experience.company
        ? `at ${cleanText(experience.company, 300)}`
        : "",
      cleanText(experience.description, 3000),
    ]
      .filter(Boolean)
      .join(" ");

    if (text) parts.push(text);
  }

  for (const experience of analysis?.experience?.entries ?? []) {
    const text = cleanText(experience?.text, 3000);
    if (text) parts.push(text);
  }

  for (const project of analysis?.projects ?? []) {
    const title = cleanText(project?.title, 300);
    const technologies = dedupe(project?.technologies ?? []).slice(0, 50);

    const text = [
      title,
      technologies.length ? `(${technologies.join(", ")})` : "",
    ]
      .filter(Boolean)
      .join(" ");

    if (text) parts.push(text);
  }

  for (const education of profile.education ?? []) {
    const text = [
      cleanText(education.degree, 300),
      cleanText(education.fieldOfStudy, 300),
      cleanText(education.institution, 300),
    ]
      .filter(Boolean)
      .join(" ");

    if (text) parts.push(text);
  }

  for (const education of analysis?.education?.entries ?? []) {
    const text = [
      cleanText(education?.degree, 300),
      cleanText(education?.field, 300),
    ]
      .filter(Boolean)
      .join(" ");

    if (text) parts.push(text);
  }

  const certifications = dedupe(analysis?.certifications ?? []);

  if (certifications.length > 0) {
    parts.push(`Certifications: ${certifications.join(", ")}`);
  }

  return parts.filter(Boolean).join("\n").slice(0, MAX_TEXT);
}

/** True when at least one skill or meaningful profile text is available. */
export const hasCandidateData = (
  profile: ProfileLike,
  analysis?: AnalysisLike | null
): boolean => {
  return (
    candidateSkills(profile, analysis).length > 0 ||
    buildProfileText(profile, analysis).trim().length >= 20
  );
};

export interface MlMatchPayload {
  resume_text: string;
  job_title: string;
  job_description: string;
  job_requirements?: string;
  user_skills: string[];
  job_skills: string[];
  user_experience_years?: number;
  job_min_years: number;
  job_experience_level: string | null;
  user_education_level?: EducationLevel;
  job_education_level: string;
  user_location?: string;
  user_preferred_locations: string[];
  user_preferred_job_types: string[];
  job_location: string;
  job_is_remote: boolean;
  job_type: string | null;
}

export function buildMatchPayload(
  profile: ProfileLike,
  analysis: AnalysisLike | null | undefined,
  job: JobLike,
  now?: Date
): MlMatchPayload {
  const years = candidateYears(profile, analysis, now);
  const profileText = buildProfileText(profile, analysis);
  const skills = candidateSkills(profile, analysis);

  return {
    resume_text: profileText.slice(0, MAX_TEXT),
    job_title: cleanText(job.title, 200),
    job_description: cleanText(job.description, MAX_JOB_TEXT),
    job_requirements: cleanText(job.requirements, MAX_JOB_TEXT) || undefined,
    user_skills: skills,
    job_skills: dedupe(job.skills ?? [])
      .map((skill) => skill.slice(0, MAX_SKILL_LENGTH))
      .slice(0, MAX_SKILLS),
    user_experience_years: years,
    job_min_years:
      typeof job.minExperienceYears === "number" &&
      Number.isFinite(job.minExperienceYears)
        ? Math.max(0, Math.min(60, job.minExperienceYears))
        : 0,
    job_experience_level: normalizeExperienceLevel(job.experienceLevel),
    user_education_level: candidateEducation(profile, analysis),
    job_education_level: cleanText(job.educationLevel, 50),
    user_location: cleanText(profile.location, 300) || undefined,
    user_preferred_locations: dedupe(profile.preferences?.locations ?? []).slice(
      0,
      20
    ),
    user_preferred_job_types: [...new Set((profile.preferences?.jobTypes ?? []).map(normalizeJobType).filter((type): type is string => Boolean(type)))],
    job_location: cleanText(job.location, 300),
    job_is_remote: Boolean(job.isRemote),
    job_type: normalizeJobType(job.type),
  };
}

export interface MlRecommendJob {
  id: string;
  job_title: string;
  job_description: string;
  job_requirements?: string;
  job_skills: string[];
  job_category?: string;
  job_min_years: number;
  job_experience_level: string | null;
  job_education_level: string;
  job_location: string;
  job_is_remote: boolean;
  job_type: string | null;
}

export interface MlRecommendPayload {
  resume_text: string;
  user_skills: string[];
  user_experience_years?: number;
  user_education_level?: EducationLevel;
  user_location?: string;
  user_preferred_locations: string[];
  user_preferred_job_types: string[];
  user_categories: { label: string; probability: number }[];
  jobs: MlRecommendJob[];
  top_k: number;
  min_score: number;
}

export interface RecommendJobLike extends JobLike {
  id: string;
  category?: string;
}

export function buildRecommendPayload(
  profile: ProfileLike,
  analysis: AnalysisLike | null | undefined,
  jobs: RecommendJobLike[],
  opts: {
    categories?: { label: string; probability: number }[];
    topK: number;
    minScore: number;
  },
  now?: Date
): MlRecommendPayload {
  const candidate = buildMatchPayload(
    profile,
    analysis,
    {
      title: "",
      description: "",
      type: "",
      location: "",
      isRemote: false,
      experienceLevel: "",
      minExperienceYears: 0,
      educationLevel: "",
    },
    now
  );

  const uniqueJobs = new Map<string, RecommendJobLike>();

  for (const job of jobs) {
    const id = cleanText(job.id, 100);
    if (id && !uniqueJobs.has(id)) {
      uniqueJobs.set(id, job);
    }
  }

  const safeTopK =
    Number.isFinite(opts.topK) && opts.topK > 0
      ? Math.min(50, Math.floor(opts.topK))
      : 10;

  const safeMinScore =
    Number.isFinite(opts.minScore)
      ? Math.max(0, Math.min(100, opts.minScore))
      : 0;

  return {
    resume_text: candidate.resume_text,
    user_skills: candidate.user_skills,
    user_experience_years: candidate.user_experience_years,
    user_education_level: candidate.user_education_level,
    user_location: candidate.user_location,
    user_preferred_locations: candidate.user_preferred_locations,
    user_preferred_job_types: candidate.user_preferred_job_types,
    user_categories: (opts.categories ?? [])
      .filter(
        (category) =>
          typeof category.label === "string" &&
          Number.isFinite(category.probability)
      )
      .slice(0, 20)
      .map((category) => ({
        label: cleanText(category.label, 100),
        probability: Math.max(0, Math.min(1, category.probability)),
      })),
    jobs: Array.from(uniqueJobs.values())
      .slice(0, 300)
      .map((job) => ({
        id: job.id,
        job_title: cleanText(job.title, 200),
        job_description: cleanText(job.description, MAX_JOB_TEXT),
        job_requirements:
          cleanText(job.requirements, MAX_JOB_TEXT) || undefined,
        job_skills: dedupe(job.skills ?? [])
          .map((skill) => skill.slice(0, MAX_SKILL_LENGTH))
          .slice(0, MAX_SKILLS),
        job_category: cleanText(job.category, 100) || undefined,
        job_min_years:
          Number.isFinite(job.minExperienceYears) &&
          job.minExperienceYears >= 0
            ? Math.min(60, job.minExperienceYears)
            : 0,
        job_experience_level: normalizeExperienceLevel(job.experienceLevel),
        job_education_level: cleanText(job.educationLevel, 50),
        job_location: cleanText(job.location, 300),
        job_is_remote: Boolean(job.isRemote),
        job_type: normalizeJobType(job.type),
      })),
    top_k: safeTopK,
    min_score: safeMinScore,
  };
}

// Skill-gap payloads
export interface MlGapJob {
  id: string;
  job_title: string;
  job_description: string;
  job_requirements: string;
  job_skills: string[];
}

export interface MlSkillGapPayload {
  user_skills: string[];
  resume_text: string;
  jobs: MlGapJob[];
  max_recommendations: number;
}

export interface GapJobLike {
  id: string;
  title: string;
  description?: string;
  requirements?: string;
  skills?: string[];
}

export function buildSkillGapPayload(
  profile: ProfileLike,
  analysis: AnalysisLike | null | undefined,
  jobs: GapJobLike[],
  maxRecommendations = 8
): MlSkillGapPayload {
  return {
    user_skills: candidateSkills(profile, analysis),
    resume_text: buildProfileText(profile, analysis),
    jobs: jobs.slice(0, 300).map((job) => ({
      id: cleanText(job.id, 100),
      job_title: cleanText(job.title, 200),
      job_description: cleanText(job.description, MAX_JOB_TEXT),
      job_requirements: cleanText(job.requirements, MAX_JOB_TEXT),
      job_skills: dedupe(job.skills ?? [])
        .map((skill) => skill.slice(0, MAX_SKILL_LENGTH))
        .slice(0, MAX_SKILLS),
    })),
    max_recommendations:
      Number.isFinite(maxRecommendations) && maxRecommendations > 0
        ? Math.min(50, Math.floor(maxRecommendations))
        : 8,
  };
}


/**
 * Explains which candidate details were unavailable to the matching system.
 */
export function dataGaps(
  profile: ProfileLike,
  analysis: AnalysisLike | null | undefined,
  hasResume: boolean
): string[] {
  const notes: string[] = [];

  if (!analysis) {
    notes.push(
      hasResume
        ? "Your resume hasn't been analysed yet, so this uses your profile only."
        : "No resume on file, so this uses your profile only. Upload one for a more complete match."
    );
  }

  if (candidateYears(profile, analysis) === undefined) {
    notes.push(
      "No work experience on file: experience is not part of this score."
    );
  }

  if (candidateEducation(profile, analysis) === undefined) {
    notes.push(
      "No education level on file: education is not part of this score."
    );
  }

  return notes;
}

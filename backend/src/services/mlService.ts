import { z } from "zod";
import { env } from "../config/env";
import { ApiError } from "../utils/ApiError";
import { logSlowDependency } from "./performanceDiagnostics";
import { performance } from "node:perf_hooks";
import type { MlMatchPayload, MlRecommendPayload } from "../utils/candidateProfile";

/** Shown to users whenever the Python service can't be used. The rest of the portal keeps working. */
export const AI_UNAVAILABLE = "AI service temporarily unavailable.";

const num = z.number().finite();
const skill = z.object({ name: z.string(), category: z.string().default("Other"), mentions: z.number().int().min(1).default(1) });

/** The shape the ML service returns for POST /ml/analyze-resume. Validated so a misbehaving service can't write junk into MongoDB. */
const analysisSchema = z.object({
  analyzer_version: z.string(),
  contact: z.object({
    name: z.string().nullish(), email: z.string().nullish(), phone: z.string().nullish(),
    linkedin: z.string().nullish(), github: z.string().nullish(),
  }),
  skills: z.array(skill).max(300),
  education: z.object({
    highest_level: z.enum(["diploma", "bachelors", "masters", "phd"]).nullish(),
    entries: z.array(z.object({
      degree: z.string(), level: z.string(), field: z.string().nullish(), institution: z.string().nullish(), year: z.number().int().nullish(),
    })).max(10),
  }),
  experience: z.object({
    total_years: num, has_section: z.boolean().default(false),
    entries: z.array(z.object({ text: z.string(), start: z.string(), end: z.string(), months: z.number().int() })).max(20),
  }),
  projects: z.array(z.object({ title: z.string(), words: z.number().int(), technologies: z.array(z.string()), has_metric: z.boolean() })).max(20),
  certifications: z.array(z.string()).max(30),
  keywords: z.object({ action_verbs: z.array(z.string()), metrics_count: z.number().int() }),
  sections_found: z.array(z.string()),
  stats: z.object({ page_count: z.number().int(), word_count: z.number().int(), bullet_count: z.number().int() }),
  score: z.object({
    overall: num.min(0).max(100),
    breakdown: z.object({ skills: num, experience: num, education: num, projects: num, keywords: num, formatting: num }),
  }),
  // null/absent when the classifier model has not been trained or failed: the analysis is still valid without it
  category: z.object({
    predicted: z.string(),
    confidence: num.min(0).max(1),
    low_confidence: z.boolean(),
    top: z.array(z.object({ label: z.string(), probability: num.min(0).max(1) })).max(10),
    evidence: z.array(z.string()).max(20).default([]),
    model_version: z.string().nullish(),
  }).nullish(),
  strengths: z.array(z.string()).max(20),
  weaknesses: z.array(z.string()).max(20),
  suggestions: z.array(z.string()).max(20),
});
export type MlResumeAnalysis = z.infer<typeof analysisSchema>;

const component = z.object({
  score: num.nullable(), weight: num, effective_weight: num, label: z.string().nullable(), detail: z.record(z.string(), z.unknown()).optional(),
});
/** POST /ml/match-job. Validated so a misbehaving service can't write junk into MongoDB or the UI. */
const matchSchema = z.object({
  match_score: z.number().int().min(0).max(100),
  verdict: z.string(),
  text_similarity: num.min(0).max(1),
  matching_skills: z.array(z.string()).max(300),
  missing_skills: z.array(z.string()).max(300),
  missing_skill_details: z.array(z.object({ name: z.string(), category: z.string().default("Other"), priority: z.enum(["high", "medium"]) })).max(300),
  experience_match: z.string().nullable(),
  education_match: z.string().nullable(),
  components: z.object({ text: component, skills: component, experience: component, education: component, preferences: component }),
  explanations: z.array(z.string()).max(20),
  model_version: z.string().nullish(),
});

export type MatchComponent = { score: number | null; weight: number; effectiveWeight: number; label: string | null; detail?: Record<string, unknown> };
/** The match result in the shape the API stores and returns (camelCase). */
export interface JobMatch {
  matchScore: number;
  verdict: string;
  textSimilarity: number;
  matchingSkills: string[];
  missingSkills: string[];
  missingSkillDetails: { name: string; category: string; priority: "high" | "medium" }[];
  experienceMatch: string | null;
  educationMatch: string | null;
  components: Record<"text" | "skills" | "experience" | "education" | "preferences", MatchComponent>;
  explanations: string[];
  modelVersion?: string;
}

export interface MlHealth { status: "up" | "down"; detail?: string; version?: string; skillsLoaded?: number; models?: string[] }

const headers = (): Record<string, string> => (env.ML_SERVICE_TOKEN ? { "X-Service-Token": env.ML_SERVICE_TOKEN } : {});

/** FastAPI error bodies look like { detail: "message", code: "..." } (or a list for validation errors). */
async function errorDetail(res: Response): Promise<string | undefined> {
  try {
    const body = (await res.json()) as { detail?: unknown };
    if (typeof body.detail === "string") return body.detail;

    // FastAPI returns validation errors as an array of objects rather than a string.
    // Preserve useful input errors instead of silently replacing them with the generic fallback.
    if (Array.isArray(body.detail)) {
      const messages = body.detail
        .map((issue) => {
          if (!issue || typeof issue !== "object") return undefined;
          const item = issue as { msg?: unknown; loc?: unknown };
          if (typeof item.msg !== "string") return undefined;
          const location = Array.isArray(item.loc)
            ? item.loc.filter((part): part is string | number => typeof part === "string" || typeof part === "number").join(" ")
            : "";
          return location ? `${location}: ${item.msg}` : item.msg;
        })
        .filter((message): message is string => Boolean(message));
      if (messages.length) return messages.join("; ").slice(0, 500);
    }
    return undefined;
  } catch { return undefined; }
}

/**
 * Sends one request to the ML service and returns the parsed JSON.
 * Network failures, timeouts, 5xx and auth problems become a 503 "AI service temporarily unavailable." (logged, never thrown raw).
 * 4xx answers about the *input* (unreadable PDF, scanned PDF) are passed on as readable 4xx errors.
 */
async function call(path: string, init: RequestInit, timeoutMs = env.ML_TIMEOUT_MS): Promise<unknown> {
  let res: Response;
  const started = performance.now();
  try {
    res = await fetch(`${env.ML_SERVICE_URL}${path}`, { ...init, headers: { ...headers(), ...(init.headers as Record<string, string> | undefined) }, signal: AbortSignal.timeout(timeoutMs) });
    logSlowDependency({ dependency: "ml", operation: path, durationMs: Math.round(performance.now() - started), status: res.status, failed: !res.ok });
  } catch (err) {
    logSlowDependency({ dependency: "ml", operation: path, durationMs: Math.round(performance.now() - started), failed: true });
    console.error(`ML service unreachable (${path}):`, err instanceof Error ? err.message : err);
    throw new ApiError(503, AI_UNAVAILABLE);
  }
  if (res.ok) {
    try { return await res.json(); }
    catch { throw new ApiError(502, "The AI service returned an unreadable response."); }
  }
  const detail = await errorDetail(res);
  if (res.status === 401 || res.status === 403) {
    console.error(`ML service rejected our credentials (${path}). Check that ML_SERVICE_TOKEN matches in backend/.env and ml/.env.`);
    throw new ApiError(503, AI_UNAVAILABLE);
  }
  if (res.status === 413 || res.status === 422 || res.status === 400) throw ApiError.badRequest(detail ?? "The AI service couldn't process this file.");
  console.error(`ML service error ${res.status} (${path}): ${detail ?? ""}`);
  throw new ApiError(503, AI_UNAVAILABLE);
}

export async function checkHealth(): Promise<MlHealth> {
  const started = performance.now();
  try {
    const res = await fetch(`${env.ML_SERVICE_URL}/ml/health`, { signal: AbortSignal.timeout(2500) });
    logSlowDependency({ dependency: "ml", operation: "/ml/health", durationMs: Math.round(performance.now() - started), status: res.status, failed: !res.ok });
    if (!res.ok) return { status: "down", detail: `ML service responded ${res.status}` };
    const body = (await res.json().catch(() => ({}))) as { version?: string; skills_loaded?: number; models?: Record<string, unknown> };
    return { status: "up", version: body.version, skillsLoaded: body.skills_loaded, models: Object.keys(body.models ?? {}) };
  } catch {
    logSlowDependency({ dependency: "ml", operation: "/ml/health", durationMs: Math.round(performance.now() - started), failed: true });
    return { status: "down", detail: AI_UNAVAILABLE };
  }
}

/** Sends the stored PDF to the ML service. The service reads it in memory and keeps nothing. */
export async function analyzeResumePdf(pdf: Buffer, extraSkills: { name: string; category?: string; aliases?: string[] }[] = []): Promise<MlResumeAnalysis> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), "resume.pdf");
  form.append("extra_skills", JSON.stringify(extraSkills));
  const data = await call("/ml/analyze-resume", { method: "POST", body: form });
  const parsed = analysisSchema.safeParse(data);
  if (!parsed.success) {
    console.error("ML analyze-resume response failed validation:", parsed.error.issues.slice(0, 3));
    throw new ApiError(502, "The AI service returned an unexpected response. Please try again later.");
  }
  return parsed.data;
}

export async function extractSkills(text: string, extraSkills?: { name: string; category?: string; aliases?: string[] }[]) {
  const data = await call("/ml/extract-skills", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, extra_skills: extraSkills }),
  });
  const parsed = z.object({ skills: z.array(skill) }).safeParse(data);
  if (!parsed.success) throw new ApiError(502, "The AI service returned an unexpected response. Please try again later.");
  return parsed.data.skills;
}

const toComponent = (c: z.infer<typeof component>): MatchComponent => ({ score: c.score, weight: c.weight, effectiveWeight: c.effective_weight, label: c.label, detail: c.detail });

/**
 * Scores one candidate against one job. Uses the shorter ML_MATCH_TIMEOUT_MS because a person is waiting.
 * Throws ApiError(503, AI_UNAVAILABLE) when the service is down, slow or not trained; callers that can carry on without a score (applying) catch it.
 */
export async function matchJob(payload: MlMatchPayload): Promise<JobMatch> {
  const data = await call(
    "/ml/match-job",
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) },
    env.ML_MATCH_TIMEOUT_MS
  );
  const parsed = matchSchema.safeParse(data);
  if (!parsed.success) {
    console.error("ML match-job response failed validation:", parsed.error.issues.slice(0, 3));
    throw new ApiError(502, "The AI service returned an unexpected response. Please try again later.");
  }
  const m = parsed.data;
  const c = m.components;
  return {
    matchScore: m.match_score,
    verdict: m.verdict,
    textSimilarity: m.text_similarity,
    matchingSkills: m.matching_skills,
    missingSkills: m.missing_skills,
    missingSkillDetails: m.missing_skill_details,
    experienceMatch: m.experience_match,
    educationMatch: m.education_match,
    components: { text: toComponent(c.text), skills: toComponent(c.skills), experience: toComponent(c.experience), education: toComponent(c.education), preferences: toComponent(c.preferences) },
    explanations: m.explanations,
    modelVersion: m.model_version ?? undefined,
  };
}

const recommendSchema = z.object({
  recommendations: z.array(z.object({
    job_id: z.string(), rank: z.number().int().min(1), match_score: z.number().int().min(0).max(100), verdict: z.string(),
    text_similarity: num.min(0).max(1),
    matching_skills: z.array(z.string()).max(300), missing_skills: z.array(z.string()).max(300),
    missing_skill_details: z.array(z.object({ name: z.string(), category: z.string().default("Other"), priority: z.enum(["high", "medium"]) })).max(300),
    reasons: z.array(z.string()).max(10),
  })).max(50),
  jobs_considered: z.number().int().min(0),
  model_version: z.string().nullish(),
});

export interface MlRecommendation {
  jobId: string; rank: number; matchScore: number; verdict: string; textSimilarity: number;
  matchingSkills: string[]; missingSkills: string[]; missingSkillDetails: { name: string; category: string; priority: "high" | "medium" }[]; reasons: string[];
}

/** Ranks the given jobs for a candidate (content-based). Same timeout and failure behaviour as matchJob. */
export async function recommendJobs(payload: MlRecommendPayload): Promise<{ items: MlRecommendation[]; modelVersion?: string }> {
  const data = await call(
    "/ml/recommend-jobs",
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) },
    Math.max(env.ML_MATCH_TIMEOUT_MS, 15000) // ranking up to a few hundred jobs takes longer than one match
  );
  const parsed = recommendSchema.safeParse(data);
  if (!parsed.success) {
    console.error("ML recommend-jobs response failed validation:", parsed.error.issues.slice(0, 3));
    throw new ApiError(502, "The AI service returned an unexpected response. Please try again later.");
  }
  return {
    modelVersion: parsed.data.model_version ?? undefined,
    items: parsed.data.recommendations.map((r) => ({
      jobId: r.job_id, rank: r.rank, matchScore: r.match_score, verdict: r.verdict, textSimilarity: r.text_similarity,
      matchingSkills: r.matching_skills, missingSkills: r.missing_skills, missingSkillDetails: r.missing_skill_details, reasons: r.reasons,
    })),
  };
}

// ---------------------------------------------------------------- skill gap (Phase 10)
const gapPriority = z.enum(["high", "medium", "low"]);
const gapSkillSchema = z.object({ name: z.string(), category: z.string().default("Other"), demand: num.min(0).max(1), jobs_requiring: z.number().int().min(0), jobs_mentioning: z.number().int().min(0) });
const gapMissingSchema = gapSkillSchema.extend({ priority: gapPriority, required_share: num.min(0).max(1), reason: z.string(), missing_prerequisites: z.array(z.string()), builds_on: z.array(z.string()) });
const skillGapSchema = z.object({
  target_jobs: z.number().int().min(1), user_skill_count: z.number().int().min(0), coverage: num.min(0).max(100).nullable(),
  have_count: z.number().int().min(0), missing_count: z.number().int().min(0),
  have: z.array(gapSkillSchema).max(200), missing: z.array(gapMissingSchema).max(200),
  recommended_to_learn: z.array(z.object({ order: z.number().int(), name: z.string(), category: z.string().default("Other"), priority: gapPriority, reason: z.string(), is_prerequisite: z.boolean(), unlocks: z.array(z.string()) })).max(30),
  categories: z.array(z.object({ category: z.string(), have: z.number().int(), missing: z.number().int(), coverage: num })).max(50),
  per_job: z.array(z.object({ job_id: z.string().nullable(), coverage: num.nullable(), skills_total: z.number().int(), skills_matched: z.number().int(), missing_required: z.array(z.string()), missing_other_count: z.number().int() })).max(100),
  summary: z.string(), model_version: z.string().nullish(),
});

export type GapPriority = z.infer<typeof gapPriority>;
export interface GapSkill { name: string; category: string; demand: number; jobsRequiring: number; jobsMentioning: number }
export interface GapMissingSkill extends GapSkill { priority: GapPriority; requiredShare: number; reason: string; missingPrerequisites: string[]; buildsOn: string[] }
export interface SkillGap {
  targetJobs: number; userSkillCount: number; coverage: number | null; haveCount: number; missingCount: number;
  have: GapSkill[]; missing: GapMissingSkill[];
  recommendedToLearn: { order: number; name: string; category: string; priority: GapPriority; reason: string; isPrerequisite: boolean; unlocks: string[] }[];
  categories: { category: string; have: number; missing: number; coverage: number }[];
  perJob: { jobId: string | null; coverage: number | null; skillsTotal: number; skillsMatched: number; missingRequired: string[]; missingOtherCount: number }[];
  summary: string; modelVersion?: string;
}

const toGapSkill = (s: z.infer<typeof gapSkillSchema>): GapSkill => ({ name: s.name, category: s.category, demand: s.demand, jobsRequiring: s.jobs_requiring, jobsMentioning: s.jobs_mentioning });

/** Skills the candidate lacks for the given jobs, with priority and a learning path. Same timeout and failure behaviour as the other ML calls. */
export async function skillGap(payload: import("../utils/candidateProfile").MlSkillGapPayload): Promise<SkillGap> {
  const data = await call(
    "/ml/skill-gap",
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) },
    Math.max(env.ML_MATCH_TIMEOUT_MS, 15000)
  );
  const parsed = skillGapSchema.safeParse(data);
  if (!parsed.success) {
    console.error("ML skill-gap response failed validation:", parsed.error.issues.slice(0, 3));
    throw new ApiError(502, "The AI service returned an unexpected response. Please try again later.");
  }
  const g = parsed.data;
  return {
    targetJobs: g.target_jobs, userSkillCount: g.user_skill_count, coverage: g.coverage, haveCount: g.have_count, missingCount: g.missing_count,
    have: g.have.map(toGapSkill),
    missing: g.missing.map((m) => ({ ...toGapSkill(m), priority: m.priority, requiredShare: m.required_share, reason: m.reason, missingPrerequisites: m.missing_prerequisites, buildsOn: m.builds_on })),
    recommendedToLearn: g.recommended_to_learn.map((r) => ({ order: r.order, name: r.name, category: r.category, priority: r.priority, reason: r.reason, isPrerequisite: r.is_prerequisite, unlocks: r.unlocks })),
    categories: g.categories,
    perJob: g.per_job.map((p) => ({ jobId: p.job_id, coverage: p.coverage, skillsTotal: p.skills_total, skillsMatched: p.skills_matched, missingRequired: p.missing_required, missingOtherCount: p.missing_other_count })),
    summary: g.summary, modelVersion: g.model_version ?? undefined,
  };
}

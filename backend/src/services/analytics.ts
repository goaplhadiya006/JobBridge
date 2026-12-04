import type { Model } from "mongoose";
import { AIRecommendation } from "../models/AIRecommendation";
import { Application } from "../models/Application";
import { Company } from "../models/Company";
import { Job } from "../models/Job";
import { Resume } from "../models/Resume";
import { ResumeAnalysis } from "../models/ResumeAnalysis";
import { Skill } from "../models/Skill";
import { User } from "../models/User";

/** Everything here is computed from the database on each request. Nothing is cached, seeded or invented. */

export interface CountItem { label: string; count: number }
export interface SkillItem extends CountItem { inCatalog: boolean }
export interface SeriesPoint { date: string; count: number }

const DAY = 86400000;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Start of the UTC day `days - 1` days ago, so a 30-day chart has 30 points including today. */
function windowStart(days: number) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return new Date(d.getTime() - (days - 1) * DAY);
}

/** Documents per UTC day since `from`, with zero-filled gaps so the chart axis is continuous. */
async function dailySeries(model: Model<any>, field: string, days: number, extraMatch: object = {}): Promise<SeriesPoint[]> {
  const from = windowStart(days);
  const rows = await model.aggregate<{ _id: string; n: number }>([
    { $match: { [field]: { $gte: from }, ...extraMatch } },
    { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: `$${field}`, timezone: "UTC" } }, n: { $sum: 1 } } },
  ]);
  const byDay = new Map(rows.map((r) => [r._id, r.n]));
  const out: SeriesPoint[] = [];
  for (let i = 0; i < days; i++) {
    const date = new Date(from.getTime() + i * DAY).toISOString().slice(0, 10);
    out.push({ date, count: byDay.get(date) ?? 0 });
  }
  return out;
}

/** count / average / min / max of a numeric field, or null when no document has a value (so callers show "no data", not a fake 0). */
async function scoreStats(model: Model<any>, field: string, match: object = {}) {
  const [stats] = await model.aggregate<{ avg: number; min: number; max: number; n: number }>([
    { $match: { [field]: { $gte: 0 }, ...match } },
    { $group: { _id: null, avg: { $avg: `$${field}` }, min: { $min: `$${field}` }, max: { $max: `$${field}` }, n: { $sum: 1 } } },
  ]);
  return stats ?? null;
}

/** Group-and-count helper for a single field. */
async function countBy(model: Model<any>, field: string, match: object = {}, limit = 50): Promise<CountItem[]> {
  const rows: { _id: unknown; n: number }[] = await model.aggregate([
    { $match: { [field]: { $nin: [null, ""] }, ...match } },
    { $group: { _id: `$${field}`, n: { $sum: 1 } } },
    { $sort: { n: -1, _id: 1 } },
    { $limit: limit },
  ]);
  return rows.map((r) => ({ label: String(r._id), count: r.n }));
}

/** Counts how often each skill appears across the lists of strings found in `field` of the matching documents. Case-insensitive; first spelling seen is displayed. */
function tally(lists: string[][]): CountItem[] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const list of lists) {
    const seenInDoc = new Set<string>(); // a skill counts once per document, even if it's listed twice
    for (const raw of list) {
      const label = String(raw).trim();
      const key = label.toLowerCase();
      if (!key || seenInDoc.has(key)) continue;
      seenInDoc.add(key);
      const cur = counts.get(key);
      if (cur) cur.count += 1; else counts.set(key, { label, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

async function catalogKeys(): Promise<Set<string>> {
  const skills = await Skill.find({ isActive: true }).select("name aliases").lean();
  const keys = new Set<string>();
  for (const s of skills) { keys.add(s.name.toLowerCase()); for (const a of s.aliases ?? []) keys.add(a.toLowerCase()); }
  return keys;
}
const withCatalog = (items: CountItem[], keys: Set<string>): SkillItem[] => items.map((i) => ({ ...i, inCatalog: keys.has(i.label.toLowerCase()) }));


const BUCKETS = [[0, 20, "0-19"], [20, 40, "20-39"], [40, 60, "40-59"], [60, 80, "60-79"], [80, 101, "80-100"]] as const;
/** Counts documents per score range with plain count queries (works on every MongoDB-compatible server, unlike $bucket). */
async function scoreBuckets(model: { countDocuments: (f: object) => Promise<number> }, field: string, extra: object = {}): Promise<CountItem[]> {
  const counts = await Promise.all(BUCKETS.map(([lo, hi]) => model.countDocuments({ ...extra, [field]: { $gte: lo, $lt: hi } })));
  return BUCKETS.map(([, , label], i) => ({ label, count: counts[i] }));
}

/** Only jobs that are live: published, not blocked by moderation. */
const liveJob = { status: "published", isBlocked: false };

export async function overview() {
  const [users, recruiters, seekers, admins, blockedUsers, companies, verifiedCompanies, jobs, internships, openJobs, applications, resumes, analyses] = await Promise.all([
    User.countDocuments({}), User.countDocuments({ role: "recruiter" }), User.countDocuments({ role: "job_seeker" }), User.countDocuments({ role: "admin" }),
    User.countDocuments({ isBlocked: true }), Company.countDocuments({}), Company.countDocuments({ isVerified: true }),
    Job.countDocuments({ type: { $ne: "internship" } }), Job.countDocuments({ type: "internship" }), Job.countDocuments(liveJob),
    Application.countDocuments({}), Resume.countDocuments({}), ResumeAnalysis.countDocuments({}),
  ]);
  const [matchAgg, resumeAgg] = await Promise.all([scoreStats(Application, "matchScore"), scoreStats(ResumeAnalysis, "overallScore")]);
  return {
    users, recruiters, jobSeekers: seekers, admins, blockedUsers, companies, verifiedCompanies,
    jobs, internships, openListings: openJobs, applications, resumes, resumeAnalyses: analyses,
    // null (not 0) when nothing has been scored yet, so the UI can say "no data" instead of showing a fake zero
    averageMatchScore: matchAgg ? round1(matchAgg.avg) : null, scoredApplications: matchAgg?.n ?? 0,
    averageResumeScore: resumeAgg ? round1(resumeAgg.avg) : null,
  };
}

export async function trends(days: number) {
  const [users, jobs, applications] = await Promise.all([
    dailySeries(User, "createdAt", days),
    dailySeries(Job, "createdAt", days),
    dailySeries(Application, "createdAt", days),
  ]);
  return { days, users, jobs, applications };
}

export async function distributions() {
  const [jobCategories, applicationStatuses, userRoles, jobTypes] = await Promise.all([
    countBy(Job, "category", liveJob), countBy(Application, "status"), countBy(User, "role"), countBy(Job, "type", liveJob),
  ]);
  return { jobCategories, applicationStatuses, userRoles, jobTypes };
}

/** Skill statistics read at most this many documents per collection; `capped` tells the UI when a larger database was truncated. */
const SCAN_CAP = 20000;

/** Skills that appear in the database, ranked. `limit` caps each list. */
export async function skillStats(limit = 15) {
  const [analyses, jobs, apps, recs, keys] = await Promise.all([
    ResumeAnalysis.find({}).select("skills.name").sort({ analyzedAt: -1 }).limit(SCAN_CAP).lean(),
    Job.find(liveJob).select("skills").sort({ publishedAt: -1 }).limit(SCAN_CAP).lean(),
    Application.find({ "missingSkills.0": { $exists: true } }).select("missingSkills").sort({ createdAt: -1 }).limit(SCAN_CAP).lean(),
    AIRecommendation.find({}).select("items.missingSkills").sort({ generatedAt: -1 }).limit(SCAN_CAP).lean(),
    catalogKeys(),
  ]);
  const onResumes = tally(analyses.map((a) => (a.skills ?? []).map((s) => s.name)));
  const demanded = tally(jobs.map((j) => j.skills ?? []));
  const missingInApplications = tally(apps.map((a) => a.missingSkills ?? []));
  // From the stored recommendation lists: one count per user and skill, so one person with a long list doesn't dominate.
  const missingInRecommendations = tally(recs.map((r) => (r.items ?? []).flatMap((i) => i.missingSkills ?? [])));
  return {
    capped: [analyses, jobs, apps, recs].some((l) => l.length >= SCAN_CAP),
    resumesAnalysed: analyses.length, liveJobs: jobs.length, applicationsWithGaps: apps.length, usersWithRecommendations: recs.length,
    mostCommonOnResumes: withCatalog(onResumes.slice(0, limit), keys),
    mostDemandedInJobs: withCatalog(demanded.slice(0, limit), keys),
    mostMissingInApplications: withCatalog(missingInApplications.slice(0, limit), keys),
    mostMissingInRecommendations: withCatalog(missingInRecommendations.slice(0, limit), keys),
    // skills people use that the portal's catalogue doesn't know yet: a to-do list for the admin
    notInCatalog: withCatalog(tally([...analyses.map((a) => (a.skills ?? []).map((s) => s.name)), ...jobs.map((j) => j.skills ?? [])]), keys).filter((s) => !s.inCatalog).slice(0, limit),
  };
}

/** Jobs that appear most often in stored recommendation lists, with their average match, most recommended first. */
async function topRecommended(limit: number) {
  const lists = await AIRecommendation.find({}).select({ items: 1, _id: 0 }).lean<{ items?: { job: unknown; matchScore?: number }[] }[]>();
  const acc = new Map<string, { _id: unknown; n: number; sum: number; scored: number }>();
  for (const l of lists) for (const it of l.items ?? []) {
    const key = String(it.job); const e = acc.get(key) ?? { _id: it.job, n: 0, sum: 0, scored: 0 };
    e.n += 1; if (typeof it.matchScore === "number") { e.sum += it.matchScore; e.scored += 1; } acc.set(key, e);
  }
  return [...acc.values()].map((e) => ({ _id: e._id, n: e.n, avg: e.scored ? e.sum / e.scored : 0 })).sort((a, b) => b.n - a.n || b.avg - a.avg).slice(0, limit);
}

/** AI/ML analytics: every number comes from stored results of the ML service (resume analyses, application match scores, recommendation lists). */
export async function mlStats(limit = 10) {
  const [resumeAgg, resumeBuckets, categories, lowConfidence, matchAgg, matchBuckets, topRecs] = await Promise.all([
    scoreStats(ResumeAnalysis, "overallScore"),
    scoreBuckets(ResumeAnalysis, "overallScore"),
    countBy(ResumeAnalysis, "category.predicted", {}, limit),
    ResumeAnalysis.countDocuments({ "category.lowConfidence": true }),
    scoreStats(Application, "matchScore"),
    scoreBuckets(Application, "matchScore"),
    topRecommended(limit),
  ]);

  const jobs = await Job.find({ _id: { $in: topRecs.map((r) => r._id) } }).select("title category company").populate("company", "name").lean();
  const byId = new Map(jobs.map((j) => [String(j._id), j]));
  const topRecommendedJobs = topRecs.flatMap((r) => {
    const j = byId.get(String(r._id));
    if (!j) return []; // job deleted since the list was stored
    const company = j.company && typeof j.company === "object" && "name" in j.company ? String((j.company as { name: string }).name) : "";
    return [{ jobId: String(j._id), title: j.title, category: j.category, company, timesRecommended: r.n, averageMatch: Math.round(r.avg) }];
  });

  const r = resumeAgg, m = matchAgg;
  return {
    resumeScore: { average: r ? round1(r.avg) : null, min: r?.min ?? null, max: r?.max ?? null, analysed: r?.n ?? 0, distribution: resumeBuckets },
    resumeCategories: { items: categories, lowConfidence, classified: categories.reduce((s, c) => s + c.count, 0) },
    matchScore: { average: m ? round1(m.avg) : null, min: m?.min ?? null, max: m?.max ?? null, scoredApplications: m?.n ?? 0, distribution: matchBuckets },
    topRecommendedJobs,
  };
}

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app";
import { registerVerified } from "./helpers/auth";
import { connectDB, disconnectDB } from "../src/config/db";
import { env } from "../src/config/env";
import { AIRecommendation } from "../src/models/AIRecommendation";
import { Application } from "../src/models/Application";
import { Company } from "../src/models/Company";
import { Job } from "../src/models/Job";
import { Notification } from "../src/models/Notification";
import { Resume } from "../src/models/Resume";
import { ResumeAnalysis } from "../src/models/ResumeAnalysis";
import { User } from "../src/models/User";
import { buildSkillGapPayload } from "../src/utils/candidateProfile";

// The ML service is replaced by a fake fetch. The fakes compute their answers from the request body (ranking by skill overlap, a gap from the
// listed skills), so the tests show what Node sends and how it maps the answer, and that nothing is hardcoded in Node.
const app = createApp();
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const signup = async (email: string, role: "job_seeker" | "recruiter") =>
  registerVerified(app, { name: email.split("@")[0], email, password: "Pas123!x", role });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

interface RecJob { id: string; job_skills: string[] }
interface RecBody { user_skills: string[]; jobs: RecJob[]; top_k: number; min_score: number }
interface GapBody { user_skills: string[]; resume_text: string; jobs: { id: string; job_title: string; job_skills: string[] }[]; max_recommendations: number }

const fakeRanker = (b: RecBody) => {
  const mine = new Set(b.user_skills.map((s) => s.toLowerCase()));
  const scored = b.jobs.map((j) => {
    const hit = j.job_skills.filter((s) => mine.has(s.toLowerCase()));
    return { j, hit, miss: j.job_skills.filter((s) => !mine.has(s.toLowerCase())), score: Math.round((100 * hit.length) / Math.max(1, j.job_skills.length)) };
  }).sort((a, b2) => b2.score - a.score).slice(0, b.top_k);
  return json({
    recommendations: scored.map((x, i) => ({ job_id: x.j.id, rank: i + 1, match_score: x.score, verdict: x.score >= 70 ? "Strong candidate" : "Partial fit", text_similarity: 0.2, matching_skills: x.hit, missing_skills: x.miss, missing_skill_details: [], reasons: [] })),
    jobs_considered: b.jobs.length, model_version: "fake-ranker",
  });
};
const fakeGap = (b: GapBody) => {
  const mine = new Set(b.user_skills.map((s) => s.toLowerCase()));
  const demand = new Map<string, number>();
  for (const j of b.jobs) for (const s of j.job_skills) demand.set(s, (demand.get(s) ?? 0) + 1);
  const n = b.jobs.length;
  const all = [...demand.entries()];
  const have = all.filter(([s]) => mine.has(s.toLowerCase()));
  const missing = all.filter(([s]) => !mine.has(s.toLowerCase())).sort((a, b2) => b2[1] - a[1] || a[0].localeCompare(b2[0]));
  const row = ([name, c]: [string, number]) => ({ name, category: "Other", demand: c / n, jobs_requiring: c, jobs_mentioning: 0 });
  return json({
    target_jobs: n, user_skill_count: mine.size, coverage: all.length ? Math.round((1000 * have.length) / all.length) / 10 : null, have_count: have.length, missing_count: missing.length,
    have: have.map(row),
    missing: missing.map((m) => ({ ...row(m), priority: m[1] / n >= 0.5 ? "high" : "medium", required_share: m[1] / n, reason: `Listed as required in ${m[1]} of ${n} jobs.`, missing_prerequisites: [], builds_on: [] })),
    recommended_to_learn: missing.slice(0, b.max_recommendations).map((m, i) => ({ order: i + 1, name: m[0], category: "Other", priority: "high", reason: "x", is_prerequisite: false, unlocks: [] })),
    categories: [], per_job: b.jobs.map((j) => ({ job_id: j.id, coverage: 50, skills_total: j.job_skills.length, skills_matched: 1, missing_required: [], missing_other_count: 0 })),
    summary: `fake summary for ${n} job(s)`, model_version: "fake-gap",
  });
};

let seeker: string, beginner: string, recruiter: string, ids: Record<string, string>;
let rec: RecBody[], gap: GapBody[];
let respondGap: (b: GapBody) => Response;
let fetchMock: ReturnType<typeof vi.spyOn>;
const get = (q = "", token = seeker) => request(app).get(`/api/skill-gap${q}`).set(bearer(token));
const post = (t: string, body: object) => request(app).post("/api/jobs").set(bearer(recruiter)).send({ description: "Build things for our product team every day.", type: "full_time", location: "Ahmedabad", status: "published", ...body, title: t });

beforeAll(async () => { await connectDB(); await AIRecommendation.init(); await Resume.init().catch((e) => { if (!/partialFilterExpression/.test(String(e))) throw e; }); await ResumeAnalysis.init(); });
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); });
beforeEach(async () => {
  await Promise.all([User, Company, Job, Application, Notification, AIRecommendation, Resume, ResumeAnalysis].map((m) => m.deleteMany({})));
  [seeker, beginner, recruiter] = [await signup("asha@example.com", "job_seeker"), await signup("ravi@example.com", "job_seeker"), await signup("rec@example.com", "recruiter")];
  await request(app).post("/api/companies").set(bearer(recruiter)).send({ name: "Acme Tech" });
  ids = {};
  ids.py = (await post("Python Developer", { skills: ["Python", "MongoDB", "Docker"], category: "Python Developer" })).body.job._id;
  ids.py2 = (await post("Backend Engineer", { skills: ["Python", "Docker", "AWS"], category: "Python Developer" })).body.job._id;
  ids.web = (await post("Web Developer", { skills: ["React", "Node.js"], category: "Web Developer" })).body.job._id;
  ids.draft = (await post("Draft Job", { skills: ["Python"], status: "draft", category: "Python Developer" })).body.job._id;
  await request(app).put("/api/users/me").set(bearer(seeker)).send({ skills: ["Python", "MongoDB"] });

  rec = []; gap = []; respondGap = fakeGap;
  const real = globalThis.fetch;
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (!url.startsWith(env.ML_SERVICE_URL)) return real(input, init);
    expect((init?.headers as Record<string, string>)["X-Service-Token"]).toBe("test-ml-token");
    if (url.endsWith("/ml/recommend-jobs")) { const b = JSON.parse(String(init?.body)) as RecBody; rec.push(b); return fakeRanker(b); }
    if (url.endsWith("/ml/skill-gap")) { const b = JSON.parse(String(init?.body)) as GapBody; gap.push(b); return respondGap(b); }
    return json({ detail: "not found" }, 404);
  });
});
afterEach(() => { fetchMock.mockRestore(); });

describe("GET /api/skill-gap", () => {
  it("compares the candidate with one job: sends their skills and that job, maps the answer", async () => {
    const res = await get(`?jobId=${ids.py}`);
    expect(res.status).toBe(200);
    expect(gap).toHaveLength(1);
    expect(rec).toHaveLength(0); // no ranking needed for a chosen job
    expect(gap[0].user_skills).toEqual(["Python", "MongoDB"]);
    expect(gap[0].jobs.map((j) => j.id)).toEqual([ids.py]);
    expect(gap[0].jobs[0].job_skills).toEqual(["Python", "MongoDB", "Docker"]);
    expect(res.body.target).toMatchObject({ kind: "job", count: 1 });
    expect(res.body.target.jobs[0]).toMatchObject({ id: ids.py, title: "Python Developer", company: { name: "Acme Tech" } });
    expect(res.body.gap.coverage).toBe(66.7);
    expect(res.body.gap.missing.map((m: { name: string }) => m.name)).toEqual(["Docker"]);
    expect(res.body.gap.missing[0]).toMatchObject({ priority: "high", jobsRequiring: 1, requiredShare: 1, missingPrerequisites: [] });
    expect(res.body.gap.recommendedToLearn[0]).toMatchObject({ order: 1, name: "Docker", isPrerequisite: false });
    expect(res.body.gap.perJob[0].jobId).toBe(ids.py);
    expect(res.body.basis).toMatchObject({ resume: null, resumeAnalyzed: false });
  });

  it("changes when the candidate changes: nothing is hardcoded", async () => {
    await request(app).put("/api/users/me").set(bearer(seeker)).send({ skills: ["Python", "MongoDB", "Docker"] });
    expect((await get(`?jobId=${ids.py}`)).body.gap.missing).toEqual([]);
  });

  it("compares with the live jobs of a category only (no drafts, other categories)", async () => {
    const res = await get("?category=Python%20Developer");
    expect(res.status).toBe(200);
    expect(gap[0].jobs.map((j) => j.id).sort()).toEqual([ids.py, ids.py2].sort());
    expect(res.body.target).toMatchObject({ kind: "category", category: "Python Developer", count: 2 });
    expect(res.body.gap.missing.map((m: { name: string }) => m.name)).toEqual(["Docker", "AWS"]); // Docker is wanted by 2 jobs, AWS by 1
  });

  it("lets a beginner with no skills ask what a job or a category needs", async () => {
    const res = await get(`?jobId=${ids.web}`, beginner);
    expect(res.status).toBe(200);
    expect(gap[0].user_skills).toEqual([]);
    expect(res.body.gap.missing.map((m: { name: string }) => m.name)).toEqual(["Node.js", "React"]);
    expect((await get("?category=Web%20Developer", beginner)).status).toBe(200);
  });

  it("by default compares with the best recommended jobs, in ranking order, leaving out jobs already applied to", async () => {
    await request(app).post("/api/applications").set(bearer(seeker)).send({ jobId: ids.py2 });
    const res = await get();
    expect(res.status).toBe(200);
    expect(rec[0].top_k).toBe(5);
    expect(rec[0].jobs.map((j) => j.id)).not.toContain(ids.py2);
    expect(res.body.target.kind).toBe("recommended");
    expect(res.body.target.jobs.map((j: { title: string }) => j.title)).toEqual(["Python Developer", "Web Developer"]);
    expect(res.body.target.jobs[0].matchScore).toBe(67);
    expect(gap[0].jobs.map((j) => j.id)).toEqual([ids.py, ids.web]);
  });

  it("needs something to rank for the default target, but not for a chosen job", async () => {
    const res = await get("", beginner);
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual({ code: "NO_CANDIDATE_DATA" });
    expect(gap).toHaveLength(0);
  });

  it("returns an empty comparison with a message when no jobs are open", async () => {
    await Job.updateMany({ category: "Python Developer" }, { status: "closed" });
    const res = await get("?category=Python%20Developer");
    expect(res.status).toBe(200);
    expect(res.body.gap).toBeNull();
    expect(res.body.target.count).toBe(0);
    expect(res.body.message).toMatch(/no open/i);
    expect(gap).toHaveLength(0); // nothing sent to the ML service
  });

  it("uses the chosen resume's analysis for skills", async () => {
    const user = (await User.findOne({ email: "asha@example.com" }))!;
    const resume = await Resume.create({ user: user._id, originalName: "cv.pdf", storageKey: "x", sizeBytes: 10, sha256: "a".repeat(64), pageCount: 1, wordCount: 100, hasText: true, isPrimary: true });
    const score = 70;
    await ResumeAnalysis.create({ user: user._id, resume: resume._id, analyzerVersion: "t", overallScore: score, breakdown: { skills: score, experience: score, education: score, projects: score, keywords: score, formatting: score }, skills: [{ name: "Docker", category: "Cloud & DevOps", mentions: 2 }], analyzedAt: new Date() });
    const res = await get(`?jobId=${ids.py}`);
    expect(gap[0].user_skills).toEqual(["Python", "MongoDB", "Docker"]);
    expect(res.body.gap.missing).toEqual([]);
    expect(res.body.basis).toMatchObject({ resume: { name: "cv.pdf" }, resumeAnalyzed: true });
    // somebody else's resume cannot be used
    const other = (await User.findOne({ email: "ravi@example.com" }))!;
    const theirs = await Resume.create({ user: other._id, originalName: "theirs.pdf", storageKey: "y", sizeBytes: 10, sha256: "b".repeat(64), pageCount: 1, wordCount: 100, hasText: true, isPrimary: true });
    expect((await get(`?jobId=${ids.py}&resumeId=${theirs._id}`)).status).toBe(404);
  });

  it("validates the query and the target job", async () => {
    expect((await get("?jobId=nope")).status).toBe(400);
    expect((await get("?category=Astronaut")).status).toBe(400);
    expect((await get(`?jobId=${ids.py}&category=Web%20Developer`)).status).toBe(400);
    expect((await get("?resumeId=nope")).status).toBe(400);
    expect((await get(`?jobId=${ids.draft}`)).status).toBe(404); // draft
    expect((await get(`?jobId=${new mongoose.Types.ObjectId()}`)).status).toBe(404);
    await Job.updateOne({ _id: ids.py }, { isBlocked: true });
    expect((await get(`?jobId=${ids.py}`)).status).toBe(404);
    await Company.updateMany({}, { isBlocked: true });
    expect((await get(`?jobId=${ids.web}`)).status).toBe(404);
    expect(gap).toHaveLength(0);
  });

  it("is only for job seekers", async () => {
    expect((await request(app).get("/api/skill-gap")).status).toBe(401);
    expect((await get("", recruiter)).status).toBe(403);
  });

  it("answers 'AI service temporarily unavailable.' (503) and does not crash when the ML service is down", async () => {
    fetchMock.mockImplementation(async () => { throw new TypeError("fetch failed"); });
    const res = await get(`?jobId=${ids.py}`);
    expect(res.status).toBe(503);
    expect(res.body.message).toBe("AI service temporarily unavailable.");
    expect((await request(app).get("/api/jobs")).status).toBe(200); // the rest of the portal still works
  });

  it("answers 502 when the ML service returns something unexpected", async () => {
    respondGap = () => json({ coverage: "lots" });
    const res = await get(`?jobId=${ids.py}`);
    expect(res.status).toBe(502);
  });
});

describe("buildSkillGapPayload", () => {
  it("combines profile and resume skills, trims lengths and drops duplicates", () => {
    const p = buildSkillGapPayload(
      { skills: ["Python", " python ", "Docker"] }, { skills: [{ name: "AWS" }, { name: "docker" }] },
      [{ id: "1", title: "T".repeat(300), description: "d", skills: ["Go", "go", "x".repeat(100)] }], 5
    );
    expect(p.user_skills).toEqual(["Python", "Docker", "AWS"]);
    expect(p.jobs[0].job_title).toHaveLength(200);
    expect(p.jobs[0].job_skills).toEqual(["Go", "x".repeat(60)]);
    expect(p.max_recommendations).toBe(5);
    expect(p.resume_text).toContain("Skills: Python, Docker, AWS");
  });
});

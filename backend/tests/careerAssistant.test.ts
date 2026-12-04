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

// ML service replaced by a fake fetch; the answers are computed from the request body.
const app = createApp();
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const signup = async (email: string, role: "job_seeker" | "recruiter") =>
  registerVerified(app, { name: email.split("@")[0], email, password: "Pas123!x", role });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

interface Body { user_skills: string[]; jobs: { id: string; job_skills: string[] }[]; top_k?: number; max_recommendations?: number }
const ranker = (b: Body) => {
  const mine = new Set(b.user_skills.map((s) => s.toLowerCase()));
  const scored = b.jobs.map((j) => ({ j, hit: j.job_skills.filter((s) => mine.has(s.toLowerCase())), miss: j.job_skills.filter((s) => !mine.has(s.toLowerCase())) }))
    .map((x) => ({ ...x, score: Math.round((100 * x.hit.length) / Math.max(1, x.j.job_skills.length)) })).sort((a, c) => c.score - a.score).slice(0, b.top_k);
  return json({ recommendations: scored.map((x, i) => ({ job_id: x.j.id, rank: i + 1, match_score: x.score, verdict: "Partial fit", text_similarity: 0.1, matching_skills: x.hit, missing_skills: x.miss, missing_skill_details: [], reasons: [] })), jobs_considered: b.jobs.length });
};
const gapper = (b: Body) => {
  const mine = new Set(b.user_skills.map((s) => s.toLowerCase()));
  const demand = new Map<string, number>();
  for (const j of b.jobs) for (const s of j.job_skills) demand.set(s, (demand.get(s) ?? 0) + 1);
  const miss = [...demand.entries()].filter(([s]) => !mine.has(s.toLowerCase())).sort((a, c) => c[1] - a[1] || a[0].localeCompare(c[0]));
  const n = b.jobs.length;
  return json({
    target_jobs: n, user_skill_count: mine.size, coverage: 40, have_count: demand.size - miss.length, missing_count: miss.length, have: [],
    missing: miss.map(([name, c]) => ({ name, category: "Other", demand: c / n, jobs_requiring: c, jobs_mentioning: 0, priority: "high", required_share: c / n, reason: "r", missing_prerequisites: [], builds_on: [] })),
    recommended_to_learn: miss.slice(0, 8).map(([name], i) => ({ order: i + 1, name: name === "Docker" ? "Docker" : name, category: "Other", priority: "high", reason: "r", is_prerequisite: false, unlocks: [] })),
    categories: [], per_job: [], summary: "fake summary",
  });
};

let seeker: string, beginner: string, recruiter: string, ids: Record<string, string>;
let mlDown: boolean;
let fetchMock: ReturnType<typeof vi.spyOn>;
const get = (token = seeker) => request(app).get("/api/career-assistant").set(bearer(token));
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
  await request(app).put("/api/users/me").set(bearer(seeker)).send({ skills: ["Python", "MongoDB"] });

  mlDown = false;
  const real = globalThis.fetch;
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (!url.startsWith(env.ML_SERVICE_URL)) return real(input, init);
    if (mlDown) throw new TypeError("fetch failed");
    const b = JSON.parse(String(init?.body)) as Body;
    if (url.endsWith("/ml/recommend-jobs")) return ranker(b);
    if (url.endsWith("/ml/skill-gap")) return gapper(b);
    return json({ detail: "not found" }, 404);
  });
});
afterEach(() => { fetchMock.mockRestore(); vi.unstubAllEnvs(); });

const addAnalysis = async (email = "asha@example.com") => {
  const user = (await User.findOne({ email }))!;
  const resume = await Resume.create({ user: user._id, originalName: "cv.pdf", storageKey: "x", sizeBytes: 10, sha256: "a".repeat(64), pageCount: 1, wordCount: 100, hasText: true, isPrimary: true });
  const s = 82;
  await ResumeAnalysis.create({
    user: user._id, resume: resume._id, analyzerVersion: "t", overallScore: s, breakdown: { skills: s, experience: 70, education: 90, projects: 80, keywords: 76, formatting: 85 },
    strengths: ["Strong Python skills", "Good project experience", "Relevant technical skills", "Fourth"], weaknesses: ["Missing cloud skills"], suggestions: ["Add measurable achievements"],
    skills: [{ name: "Python", category: "Programming", mentions: 3 }], analyzedAt: new Date(),
    category: { predicted: "Python Developer", confidence: 0.91, lowConfidence: false, top: [{ label: "Python Developer", probability: 0.91 }, { label: "Data Analyst", probability: 0.05 }, { label: "Web Developer", probability: 0.03 }] },
  });
};

describe("GET /api/career-assistant", () => {
  it("combines the saved resume analysis with a live best job and the skills still missing", async () => {
    await addAnalysis();
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body.resume).toMatchObject({ name: "cv.pdf", score: 82, strengths: ["Strong Python skills", "Good project experience", "Relevant technical skills"], weaknesses: ["Missing cloud skills"] });
    expect(res.body.resume.breakdown.education).toBe(90);
    expect(res.body.topCareer).toEqual({ label: "Python Developer", confidence: 0.91, lowConfidence: false });
    expect(res.body.careerPaths.map((p: { label: string; openJobs: number }) => [p.label, p.openJobs])).toEqual([["Python Developer", 2], ["Data Analyst", 0], ["Web Developer", 1]]);
    expect(res.body.ai).toEqual({ available: true, stale: false });
    expect(res.body.recommendedJob).toMatchObject({ matchScore: 67, matchingSkills: ["Python", "MongoDB"], missingSkills: ["Docker"] });
    expect(res.body.recommendedJob.job).toMatchObject({ title: "Python Developer", company: { name: "Acme Tech" } });
    expect(res.body.missingSkills[0]).toBe("Docker"); // wanted by both Python jobs among the top 3
    expect(res.body.recommendedSkills).toContain("Docker");
    expect(res.body.skillGap).toMatchObject({ targetJobs: 3, summary: "fake summary" });
  });

  it("works from the profile alone (no resume): no score, but a live job and skills", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body.resume).toBeNull();
    expect(res.body.topCareer).toBeNull();
    expect(res.body.careerPaths).toEqual([]);
    expect(res.body.recommendedJob.job.title).toBe("Python Developer");
    expect(res.body.notes.join(" ")).toMatch(/No resume on file/);
  });

  it("needs something to work with", async () => {
    const res = await get(beginner);
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual({ code: "NO_CANDIDATE_DATA" });
  });

  it("keeps the saved resume parts and falls back to the last stored recommendations when the ML service is down", async () => {
    await addAnalysis();
    expect((await get()).status).toBe(200); // no stored list yet: nothing to fall back on
    await AIRecommendation.create({ user: (await User.findOne({ email: "asha@example.com" }))!._id, generatedAt: new Date(), items: [
      { job: ids.py, matchScore: 67, verdict: "Partial fit", matchingSkills: ["Python"], missingSkills: ["Docker", "MongoDB"] },
      { job: ids.py2, matchScore: 40, verdict: "Partial fit", matchingSkills: ["Python"], missingSkills: ["Docker", "AWS"] },
    ] });
    mlDown = true;
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body.ai).toEqual({ available: false, stale: true, message: "AI service temporarily unavailable. Showing your last recommendations." });
    expect(res.body.resume.score).toBe(82);
    expect(res.body.topCareer.label).toBe("Python Developer");
    expect(res.body.recommendedJob).toMatchObject({ matchScore: 67, missingSkills: ["Docker", "MongoDB"] });
    expect(res.body.missingSkills).toEqual(["Docker", "AWS", "MongoDB"]); // counted over the stored list, most frequent first
    expect(res.body.skillGap).toBeNull();
  });

  it("with the ML service down and nothing stored, still returns the resume parts and says the AI part is unavailable", async () => {
    await addAnalysis();
    mlDown = true;
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body.ai).toEqual({ available: false, stale: false, message: "AI service temporarily unavailable." });
    expect(res.body.resume.score).toBe(82);
    expect(res.body.recommendedJob).toBeNull();
    expect(res.body.missingSkills).toEqual([]);
  });

  it("says so when there are no open jobs", async () => {
    await Job.updateMany({}, { status: "closed" });
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body.ai.message).toMatch(/no open jobs/i);
    expect(res.body.recommendedJob).toBeNull();
  });

  it("is only for job seekers", async () => {
    expect((await request(app).get("/api/career-assistant")).status).toBe(401);
    expect((await get(recruiter)).status).toBe(403);
  });
});

describe("POST /api/career-assistant/guidance", () => {
  it("returns mocked OpenAI guidance using the user's goal and saved profile skills", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-only-secret");
    const response = {
      summary: "Your Python background can support a junior backend path.",
      actionSteps: ["Build an API project.", "Add tests.", "Describe only results you can verify."],
      interviewQuestions: [],
      roadmap: [{ skill: "API testing", reason: "It supports backend reliability.", steps: ["Learn HTTP tests."] }],
    };
    fetchMock.mockImplementationOnce(async (input, init) => {
      expect(String(input)).toContain("api.openai.com");
      const payload = JSON.parse(String(init?.body)) as { messages: { content: string }[] };
      expect(payload.messages[1].content).toContain("Find a junior backend role");
      expect(payload.messages[1].content).toContain("Python");
      expect(payload.messages[1].content).not.toContain("asha@example.com");
      return json({ choices: [{ message: { content: JSON.stringify(response) } }] });
    });

    const result = await request(app).post("/api/career-assistant/guidance").set(bearer(seeker)).send({
      focus: "career", goal: "Find a junior backend role", targetRole: "Backend developer",
    });
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ success: true, guidance: response });
  });

  it("requires a job-seeker session and validates the request before calling OpenAI", async () => {
    const noSession = await request(app).post("/api/career-assistant/guidance").send({ focus: "career", goal: "Find a job" });
    const invalid = await request(app).post("/api/career-assistant/guidance").set(bearer(seeker)).send({ focus: "unknown", goal: "x" });
    const recruiterResult = await request(app).post("/api/career-assistant/guidance").set(bearer(recruiter)).send({ focus: "career", goal: "Find a job" });
    expect(noSession.status).toBe(401);
    expect(invalid.status).toBe(400);
    expect(recruiterResult.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

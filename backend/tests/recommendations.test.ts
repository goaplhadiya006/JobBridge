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
import { SavedJob } from "../src/models/SavedJob";
import { User } from "../src/models/User";

// The ML service is replaced by a fake fetch. The fake ranks by how many of the job's skills the candidate listed, so the tests can
// show that the order comes from the data sent to the service and not from anything hardcoded in Node.
const app = createApp();
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const signup = async (email: string, role: "job_seeker" | "recruiter") =>
  registerVerified(app, { name: email.split("@")[0], email, password: "Pas123!x", role });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

interface SentJob { id: string; job_title: string; job_skills: string[]; job_category?: string }
interface Sent { user_skills: string[]; user_categories: unknown[]; jobs: SentJob[]; top_k: number; min_score: number }
let sent: Sent[];
let respond: (body: Sent) => Response;
const fakeRanker = (body: Sent) => {
  const mine = new Set(body.user_skills.map((s) => s.toLowerCase()));
  const scored = body.jobs.map((j) => {
    const hit = j.job_skills.filter((s) => mine.has(s.toLowerCase()));
    return { j, hit, miss: j.job_skills.filter((s) => !mine.has(s.toLowerCase())), score: Math.round((100 * hit.length) / Math.max(1, j.job_skills.length)) };
  }).filter((x) => x.score >= body.min_score).sort((a, b) => b.score - a.score).slice(0, body.top_k);
  return json({
    recommendations: scored.map((x, i) => ({
      job_id: x.j.id, rank: i + 1, match_score: x.score, verdict: x.score >= 70 ? "Strong candidate" : "Partial fit", text_similarity: 0.2,
      matching_skills: x.hit, missing_skills: x.miss, missing_skill_details: x.miss.map((name) => ({ name, category: "Other", priority: "high" })), reasons: [`Has ${x.hit.length} skills`],
    })),
    jobs_considered: body.jobs.length, model_version: "job-match-tfidf-cosine-1",
  });
};

let seeker: string, seeker2: string, recruiter: string, ids: Record<string, string>;
let fetchMock: ReturnType<typeof vi.spyOn>;
const get = (q = "", token = seeker) => request(app).get(`/api/recommendations${q}`).set(bearer(token));
const post = (t: string, body: object) => request(app).post("/api/jobs").set(bearer(recruiter)).send({ description: "Build things for our product team every day.", type: "full_time", location: "Ahmedabad", status: "published", ...body, title: t });

beforeAll(async () => { await connectDB(); await AIRecommendation.init(); });
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); });
beforeEach(async () => {
  await Promise.all([User, Company, Job, Application, Notification, SavedJob, AIRecommendation].map((m) => m.deleteMany({})));
  [seeker, seeker2, recruiter] = [await signup("asha@example.com", "job_seeker"), await signup("ravi@example.com", "job_seeker"), await signup("rec@example.com", "recruiter")];
  await request(app).post("/api/companies").set(bearer(recruiter)).send({ name: "Acme Tech" });
  ids = {};
  ids.py = (await post("Python Developer", { skills: ["Python", "MongoDB", "Docker"], category: "Python Developer" })).body.job._id;
  ids.web = (await post("Web Developer", { skills: ["React", "Node.js"], category: "Web Developer" })).body.job._id;
  ids.intern = (await post("Data Intern", { skills: ["Python", "Pandas"], type: "internship" })).body.job._id;
  ids.draft = (await post("Draft Job", { skills: ["Python"], status: "draft" })).body.job._id;
  await request(app).put("/api/users/me").set(bearer(seeker)).send({ skills: ["Python", "MongoDB"] });

  sent = [];
  respond = fakeRanker;
  const real = globalThis.fetch;
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (!url.startsWith(env.ML_SERVICE_URL)) return real(input, init);
    if (url.endsWith("/ml/recommend-jobs")) {
      expect((init?.headers as Record<string, string>)["X-Service-Token"]).toBe("test-ml-token");
      const body = JSON.parse(String(init?.body)) as Sent;
      sent.push(body);
      return respond(body);
    }
    return json({ detail: "not found" }, 404);
  });
});
afterEach(() => { fetchMock.mockRestore(); });

describe("GET /api/recommendations", () => {
  it("ranks live jobs from the database for the candidate, best first, with matching and missing skills", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body.stale).toBe(false);
    const rec = res.body.recommendations as { rank: number; matchScore: number; job: { _id: string; title: string; company: { name: string } }; matchingSkills: string[]; missingSkills: string[]; saved: boolean }[];
    expect(rec.map((r) => r.job.title)).toEqual(["Python Developer", "Data Intern", "Web Developer"]);
    expect(rec.map((r) => r.matchScore)).toEqual([67, 50, 0]);
    expect(rec[0]).toMatchObject({ rank: 1, matchingSkills: ["Python", "MongoDB"], missingSkills: ["Docker"], saved: false });
    expect(rec[0].job.company.name).toBe("Acme Tech");
    // only live jobs were sent: the draft is not in the pool
    expect(sent[0].jobs.map((j) => j.id).sort()).toEqual([ids.py, ids.web, ids.intern].sort());
    expect(sent[0].user_skills).toEqual(["Python", "MongoDB"]);
    expect(sent[0].jobs.find((j) => j.id === ids.py)?.job_category).toBe("Python Developer");
  });

  it("changes when the candidate changes: nothing is hardcoded", async () => {
    await request(app).put("/api/users/me").set(bearer(seeker2)).send({ skills: ["React", "Node.js"] });
    expect(((await get("", seeker2)).body.recommendations[0]).job.title).toBe("Web Developer");
    expect(((await get()).body.recommendations[0]).job.title).toBe("Python Developer");
  });

  it("leaves out jobs already applied to, blocked jobs and jobs of blocked companies; marks saved ones", async () => {
    await request(app).post("/api/applications").set(bearer(seeker)).send({ jobId: ids.py });
    await request(app).post(`/api/saved-jobs/${ids.web}`).set(bearer(seeker));
    await Job.updateOne({ _id: ids.intern }, { isBlocked: true });
    const res = await get();
    expect(res.body.recommendations.map((r: { job: { title: string } }) => r.job.title)).toEqual(["Web Developer"]);
    expect(res.body.recommendations[0].saved).toBe(true);
    await Company.updateMany({}, { isBlocked: true });
    expect((await get()).body.recommendations).toEqual([]);
  });

  it("passes limit, type and minScore to the ranking and validates them", async () => {
    expect((await get("?limit=1")).body.recommendations).toHaveLength(1);
    expect(sent.at(-1)!.top_k).toBe(1);
    expect(sent.at(-1)!.min_score).toBe(0);
    const interns = await get("?type=internship");
    expect(interns.body.recommendations.map((r: { job: { title: string } }) => r.job.title)).toEqual(["Data Intern"]);
    expect((await get("?minScore=60")).body.recommendations).toHaveLength(1);
    expect(sent.at(-1)!.min_score).toBe(60);
    expect((await get("?limit=0")).status).toBe(400);
    expect((await get("?type=nope")).status).toBe(400);
    expect((await get("?resumeId=bad")).status).toBe(400);
  });

  it("does not call the ML service when there are no jobs to rank", async () => {
    await Job.deleteMany({});
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body.recommendations).toEqual([]);
    expect(sent).toHaveLength(0);
  });

  it("asks for profile data instead of recommending for an empty candidate", async () => {
    const res = await get("", seeker2);
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual({ code: "NO_CANDIDATE_DATA" });
    expect(sent).toHaveLength(0);
  });

  it("is for logged-in job seekers only", async () => {
    expect((await request(app).get("/api/recommendations")).status).toBe(401);
    expect((await get("", recruiter)).status).toBe(403);
  });

  it("falls back to the last list, marked stale, when the ML service is down, and reports 503 when there is no last list", async () => {
    respond = () => { throw new TypeError("fetch failed"); };
    const none = await get();
    expect(none.status).toBe(503);
    expect(none.body.message).toBe("AI service temporarily unavailable.");

    respond = fakeRanker;
    await get();
    expect(await AIRecommendation.countDocuments({ user: (await User.findOne({ email: "asha@example.com" }))!._id })).toBe(1);
    respond = () => { throw new TypeError("fetch failed"); };
    const stale = await get();
    expect(stale.status).toBe(200);
    expect(stale.body.stale).toBe(true);
    expect(stale.body.message).toMatch(/temporarily unavailable/i);
    expect(stale.body.recommendations[0].job.title).toBe("Python Developer");
    await Job.updateOne({ _id: ids.py }, { status: "closed" }); // a stored job that is no longer live is not shown
    expect((await get()).body.recommendations.map((r: { job: { title: string } }) => r.job.title)).not.toContain("Python Developer");
  });

  it("treats a garbled ML answer as an error and never stores it", async () => {
    respond = () => json({ recommendations: [{ job_id: ids.py, match_score: 900 }] });
    expect((await get()).status).toBe(502);
    expect(await AIRecommendation.countDocuments()).toBe(0);
  });

  it("notifies once when a new strong match appears after the first list", async () => {
    await get(); // first list: nothing to compare with, no notification
    expect(await Notification.countDocuments({ type: "recommended_job" })).toBe(0);
    await post("Python Backend Engineer", { skills: ["Python", "MongoDB"] });
    await get();
    const notes = await Notification.find({ type: "recommended_job" }).lean();
    expect(notes).toHaveLength(1);
    expect(notes[0].message).toContain("Python Backend Engineer");
    await get(); // same list again: not announced twice
    expect(await Notification.countDocuments({ type: "recommended_job" })).toBe(1);
  });
});

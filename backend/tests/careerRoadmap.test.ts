import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app";
import { env } from "../src/config/env";
import { connectDB, disconnectDB } from "../src/config/db";
import { Application } from "../src/models/Application";
import { CareerRoadmap } from "../src/models/CareerRoadmap";
import { Company } from "../src/models/Company";
import { Job } from "../src/models/Job";
import { Resume } from "../src/models/Resume";
import { ResumeAnalysis } from "../src/models/ResumeAnalysis";
import { User } from "../src/models/User";
import { registerVerified } from "./helpers/auth";

const app = createApp();
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const signup = (email: string, role: "job_seeker" | "recruiter" = "job_seeker") => registerVerified(app, { name: email.split("@")[0], email, password: "Pas123!x", role });
const fakeResponse = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

let owner: string, other: string, recruiter: string, jobId: string;
let fetchMock: ReturnType<typeof vi.spyOn>;
const gap = {
  target_jobs: 1, user_skill_count: 1, coverage: 33, have_count: 1, missing_count: 2,
  have: [{ name: "Python", category: "Programming", demand: 1, jobs_requiring: 1, jobs_mentioning: 0 }],
  missing: [
    { name: "SQL", category: "Database", demand: 1, jobs_requiring: 1, jobs_mentioning: 0, priority: "high", required_share: 1, reason: "Required by the target job", missing_prerequisites: [], builds_on: ["Python"] },
    { name: "Pandas", category: "Data", demand: 1, jobs_requiring: 1, jobs_mentioning: 0, priority: "medium", required_share: 1, reason: "Required by the target job", missing_prerequisites: ["SQL"], builds_on: ["Python"] },
  ],
  recommended_to_learn: [
    { order: 1, name: "SQL", category: "Database", priority: "high", reason: "Core query skill", is_prerequisite: false, unlocks: ["Pandas"] },
    { order: 2, name: "Pandas", category: "Data", priority: "medium", reason: "Common analysis tool", is_prerequisite: false, unlocks: [] },
  ],
  categories: [], per_job: [{ job_id: null, coverage: 33, skills_total: 3, skills_matched: 1, missing_required: ["SQL", "Pandas"], missing_other_count: 0 }],
  summary: "Python is already listed; this job asks for SQL and Pandas.", model_version: "test-skill-gap",
};

beforeAll(async () => { await connectDB(); await CareerRoadmap.init(); });
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); });
beforeEach(async () => {
  await Promise.all([User, Company, Job, Application, Resume, ResumeAnalysis, CareerRoadmap].map((model) => model.deleteMany({})));
  [owner, other, recruiter] = await Promise.all([signup("roadmap-owner@example.com"), signup("roadmap-other@example.com"), signup("roadmap-recruiter@example.com", "recruiter")]);
  await request(app).put("/api/users/me").set(bearer(owner)).send({ skills: ["Python"] });
  await request(app).post("/api/companies").set(bearer(recruiter)).send({ name: "Roadmap Test Company" });
  const job = await request(app).post("/api/jobs").set(bearer(recruiter)).send({
    title: "Data Analyst", description: "Analyze product data and create clear reporting for our product team.",
    type: "full_time", location: "Remote", isRemote: true, category: "Data Analyst", skills: ["Python", "SQL", "Pandas"], status: "published",
  });
  jobId = job.body.job._id;
  vi.stubEnv("OPENAI_API_KEY", "");
  const realFetch = globalThis.fetch;
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => String(input).startsWith(env.ML_SERVICE_URL) ? fakeResponse(gap) : realFetch(input, init));
});
afterEach(() => { fetchMock?.mockRestore(); vi.unstubAllEnvs(); });

describe("career roadmap API", () => {
  it("creates a target-job plan from existing skill-gap output and supports progress, pause, edit, recalculate, and delete", async () => {
    const created = await request(app).post("/api/career-roadmaps").set(bearer(owner)).send({ target: { kind: "job", jobId }, hoursPerWeek: 5 });
    expect(created.status).toBe(201);
    const id = created.body.roadmap._id as string;
    expect(created.body.roadmap.user).toBeUndefined();
    expect(created.body.roadmap).toMatchObject({ target: { kind: "job", title: "Data Analyst" }, status: "active", hoursPerWeek: 5, progress: { completed: 0, total: 2, percent: 0 } });
    expect(created.body.roadmap.source.matchedSkills).toEqual(["Python"]);
    expect(created.body.roadmap.milestones.map((item: { skill: string }) => item.skill)).toEqual(["SQL", "Pandas"]);
    expect(created.body.roadmap.milestones[1].prerequisites).toEqual(["SQL"]);
    expect(created.body.roadmap.portfolioActions.join(" ")).toContain("Data Analyst");
    expect(created.headers["cache-control"]).toContain("no-store");

    const first = created.body.roadmap.milestones[0];
    const saved = await request(app).patch(`/api/career-roadmaps/${id}`).set(bearer(owner)).send({ milestoneId: first._id, completed: true, notes: "Finished query practice" });
    expect(saved.status).toBe(200);
    expect(saved.body.roadmap.progress).toEqual({ completed: 1, total: 2, percent: 50 });
    expect(saved.body.roadmap.milestones[0].notes).toBe("Finished query practice");

    const paused = await request(app).patch(`/api/career-roadmaps/${id}`).set(bearer(owner)).send({ status: "paused", title: "My data analyst plan", hoursPerWeek: 7 });
    expect(paused.body.roadmap).toMatchObject({ status: "paused", title: "My data analyst plan", hoursPerWeek: 7 });
    expect(paused.body.roadmap.milestones[1].effortHours).toBe(7);
    expect((await request(app).patch(`/api/career-roadmaps/${id}`).set(bearer(owner)).send({ milestoneId: paused.body.roadmap.milestones[1]._id, completed: true })).status).toBe(409);
    const recalculated = await request(app).post(`/api/career-roadmaps/${id}/recalculate`).set(bearer(owner));
    expect(recalculated.status).toBe(200);
    expect(recalculated.body.roadmap.milestones[0]).toMatchObject({ status: "completed", notes: "Finished query practice" });
    expect(recalculated.body.roadmap.status).toBe("paused");

    const listed = await request(app).get("/api/career-roadmaps").set(bearer(owner));
    expect(listed.body.roadmaps).toHaveLength(1);
    expect((await request(app).get(`/api/career-roadmaps/${id}`).set(bearer(other))).status).toBe(404);
    expect((await request(app).patch(`/api/career-roadmaps/${id}`).set(bearer(other)).send({ status: "paused" })).status).toBe(404);
    expect((await request(app).delete(`/api/career-roadmaps/${id}`).set(bearer(other))).status).toBe(404);
    expect((await request(app).delete(`/api/career-roadmaps/${id}`).set(bearer(owner))).status).toBe(200);
    expect((await request(app).get("/api/career-roadmaps").set(bearer(owner))).body.roadmaps).toHaveLength(0);
  });

  it("accepts target roles, validates input, and restricts roadmap APIs to candidates", async () => {
    const role = await request(app).post("/api/career-roadmaps").set(bearer(owner)).send({ target: { kind: "role", roleTitle: "Data Analyst" } });
    expect(role.status).toBe(201);
    expect(role.body.roadmap.target).toMatchObject({ kind: "role", roleTitle: "Data Analyst" });
    expect((await request(app).post("/api/career-roadmaps").set(bearer(owner)).send({ target: { kind: "role", roleTitle: "astronaut" } })).status).toBe(400);
    expect((await request(app).post("/api/career-roadmaps").set(bearer(owner)).send({ target: { kind: "job", jobId: "bad" } })).status).toBe(400);
    expect((await request(app).get("/api/career-roadmaps")).status).toBe(401);
    expect((await request(app).get("/api/career-roadmaps").set(bearer(other))).body.roadmaps).toEqual([]);
  });
});

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app";
import { connectDB, disconnectDB } from "../src/config/db";
import { env } from "../src/config/env";
import { ActivityLog } from "../src/models/ActivityLog";
import { AIRecommendation } from "../src/models/AIRecommendation";
import { Application } from "../src/models/Application";
import { Company } from "../src/models/Company";
import { ContactMessage } from "../src/models/ContactMessage";
import { CompanyVerification } from "../src/models/CompanyVerification";
import { Job } from "../src/models/Job";
import { ModerationReport } from "../src/models/ModerationReport";
import { Resume } from "../src/models/Resume";
import { ResumeAnalysis } from "../src/models/ResumeAnalysis";
import { Skill } from "../src/models/Skill";
import { User } from "../src/models/User";
import { signToken } from "../src/utils/jwt";
import { registerVerified } from "./helpers/auth";

const app = createApp();
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const signup = async (email: string, role: "job_seeker" | "recruiter") =>
  registerVerified(app, { name: email.split("@")[0], email, password: "Pas123!x", role });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let admin: string, adminId: string, seeker: string, seeker2: string, recruiter: string;
let mlDown: boolean;
let fetchMock: ReturnType<typeof vi.spyOn>;
const get = (path: string, token = admin) => request(app).get(`/api/admin${path}`).set(bearer(token));
const send = (method: "patch" | "put" | "post" | "delete", path: string, body?: object, token = admin) => request(app)[method](`/api/admin${path}`).set(bearer(token)).send(body ?? {});
const idOf = async (email: string) => String((await User.findOne({ email }))!._id);

beforeAll(async () => { await connectDB(); await Skill.init(); });
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); });
beforeEach(async () => {
  await Promise.all([User, Company, CompanyVerification, ModerationReport, Job, Application, Resume, ResumeAnalysis, AIRecommendation, Skill, ContactMessage, ActivityLog].map((m) => m.deleteMany({})));
  const a = await User.create({ name: "Admin", email: "admin@example.com", role: "admin", passwordHash: await bcrypt.hash("Pas123!x", 4) });
  admin = signToken(a); adminId = String(a._id);
  [seeker, seeker2, recruiter] = [await signup("asha@example.com", "job_seeker"), await signup("ravi@example.com", "job_seeker"), await signup("rec@example.com", "recruiter")];
  await request(app).post("/api/companies").set(bearer(recruiter)).send({ name: "Acme Tech" });

  mlDown = false;
  const real = globalThis.fetch;
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (!url.startsWith(env.ML_SERVICE_URL)) return real(input, init);
    if (mlDown) throw new TypeError("fetch failed");
    if (url.endsWith("/ml/health")) return json({ status: "ok", version: "test-1", skills_loaded: 162, models: { classifier: {}, matcher: {} } });
    return json({ detail: "not found" }, 404);
  });
});
afterEach(() => { fetchMock.mockRestore(); });

const postJob = (title: string, over: object = {}) =>
  request(app).post("/api/jobs").set(bearer(recruiter)).send({ description: "Build things for our product team every day.", type: "full_time", location: "Ahmedabad", status: "published", category: "Python Developer", skills: ["Python"], ...over, title });

describe("admin authorization", () => {
  it("allows administrator sign-in without email verification", async () => {
    const result = await request(app).post("/api/auth/login").send({ email: "admin@example.com", password: "Pas123!x" });
    expect(result.status).toBe(200);
    expect(result.body.token).toBeTruthy();
    expect(result.body.user.emailVerified).toBeUndefined();
  });
  const paths = ["/overview", "/analytics", "/users", "/companies", "/jobs", "/internships", "/applications", "/skills", "/skills/export", "/messages", "/activity"];
  it.each(paths)("GET /api/admin%s needs a login and the admin role", async (p) => {
    expect((await request(app).get(`/api/admin${p}`)).status).toBe(401);
    expect((await get(p, seeker)).status).toBe(403);
    expect((await get(p, recruiter)).status).toBe(403);
    expect((await get(p)).status).toBe(200);
  });
  it("refuses every write for non-admins", async () => {
    const id = await idOf("ravi@example.com");
    expect((await send("patch", `/users/${id}/block`, { blocked: true }, recruiter)).status).toBe(403);
    expect((await send("post", "/skills", { name: "Rust" }, seeker)).status).toBe(403);
    expect((await send("patch", `/messages/${id}`, { status: "read" }, seeker)).status).toBe(403);
  });
});

describe("users", () => {
  it("lists with search, role filter and counts, and never exposes password hashes", async () => {
    const all = await get("/users");
    expect(all.body.pagination.total).toBe(4);
    expect(JSON.stringify(all.body)).not.toMatch(/passwordHash|tokenVersion/);
    expect((await get("/users?role=recruiter")).body.users.map((u: { email: string }) => u.email)).toEqual(["rec@example.com"]);
    expect((await get("/users?q=ASHA")).body.users).toHaveLength(1);
    await postJob("Python Developer");
    const rec = (await get("/users?role=recruiter")).body.users[0];
    expect(rec.jobCount).toBe(1);
  });

  it("blocks and unblocks; a blocked user's token stops working immediately", async () => {
    const id = await idOf("asha@example.com");
    expect((await request(app).get("/api/auth/me").set(bearer(seeker))).status).toBe(200);
    const blocked = await send("patch", `/users/${id}/block`, { blocked: true });
    expect(blocked.status).toBe(200);
    expect(blocked.body.user.isBlocked).toBe(true);
    expect((await request(app).get("/api/auth/me").set(bearer(seeker))).status).toBe(403);
    expect((await request(app).post("/api/auth/login").send({ email: "asha@example.com", password: "Pas123!x" })).status).toBe(403);
    expect((await get("/users?blocked=true")).body.users).toHaveLength(1);

    await send("patch", `/users/${id}/block`, { blocked: false });
    expect((await request(app).get("/api/auth/me").set(bearer(seeker))).status).toBe(200);
  });

  it("won't block yourself, another admin, or an unknown id", async () => {
    expect((await send("patch", `/users/${adminId}/block`, { blocked: true })).status).toBe(400);
    const other = await User.create({ name: "Admin Two", email: "admin2@example.com", role: "admin", passwordHash: "x" });
    expect((await send("patch", `/users/${other._id}/block`, { blocked: true })).status).toBe(403);
    expect((await send("patch", `/users/${new mongoose.Types.ObjectId()}/block`, { blocked: true })).status).toBe(404);
    expect((await send("patch", "/users/not-an-id/block", { blocked: true })).status).toBe(404);
    expect((await send("patch", `/users/${adminId}/block`, { blocked: "yes" })).status).toBe(400);
  });

  it("blocking a recruiter also hides their company's jobs; unblocking brings them back", async () => {
    await postJob("Python Developer");
    const id = await idOf("rec@example.com");
    expect((await request(app).get("/api/jobs")).body.jobs).toHaveLength(1);
    await send("patch", `/users/${id}/block`, { blocked: true });
    expect((await request(app).get("/api/jobs")).body.jobs).toHaveLength(0);
    await send("patch", `/users/${id}/block`, { blocked: false });
    expect((await request(app).get("/api/jobs")).body.jobs).toHaveLength(1);
  });
});

describe("companies, jobs and applications", () => {
  it("verifies and blocks companies, and a blocked company disappears from the public list", async () => {
    const [company] = (await get("/companies")).body.companies;
    expect(company).toMatchObject({ name: "Acme Tech", isVerified: false, jobCount: 0 });
    expect((await send("patch", `/companies/${company._id}`, {})).status).toBe(400);
    expect((await send("patch", `/companies/${company._id}`, { isVerified: true })).body.company.isVerified).toBe(true);
    expect((await get("/companies?verified=true")).body.companies).toHaveLength(1);
    await send("patch", `/companies/${company._id}`, { isBlocked: true });
    expect((await request(app).get("/api/companies")).body.companies).toHaveLength(0);
    expect((await get("/companies?blocked=true")).body.companies).toHaveLength(1);
  });

  it("separates jobs from internships and moderates (blocks) a job", async () => {
    const job = (await postJob("Python Developer")).body.job;
    const intern = (await postJob("Data Intern", { type: "internship" })).body.job;
    expect((await get("/jobs")).body.jobs.map((j: { title: string }) => j.title)).toEqual(["Python Developer"]);
    expect((await get("/internships")).body.jobs.map((j: { title: string }) => j.title)).toEqual(["Data Intern"]);

    await send("patch", `/jobs/${job._id}/moderation`, { isBlocked: true });
    expect((await request(app).get("/api/jobs")).body.jobs).toHaveLength(0);
    expect((await request(app).get(`/api/jobs/${job._id}`)).status).toBe(404);
    expect((await get("/jobs?blocked=true")).body.jobs).toHaveLength(1);
    // the recruiter can't republish a moderated job
    expect((await request(app).patch(`/api/jobs/${job._id}/status`).set(bearer(recruiter)).send({ status: "published" })).status).toBe(403);
    await send("patch", `/jobs/${intern._id}/moderation`, { isBlocked: true }); // same endpoint for internships
    expect((await get("/internships?blocked=true")).body.jobs).toHaveLength(1);
    expect((await send("patch", `/jobs/${job._id}/moderation`, { isBlocked: "x" })).status).toBe(400);
  });

  it("lists applications with filters, search and application counts", async () => {
    const job = (await postJob("Python Developer")).body.job;
    const [a, b] = [await User.findOne({ email: "asha@example.com" }), await User.findOne({ email: "ravi@example.com" })];
    await Application.create({ user: a!._id, job: job._id, matchScore: 80, matchingSkills: ["Python"], missingSkills: [] });
    await Application.create({ user: b!._id, job: job._id, status: "shortlisted" }); // never scored
    expect((await get("/jobs")).body.jobs[0].applicationCount).toBe(2);

    const all = await get("/applications");
    expect(all.body.pagination.total).toBe(2);
    expect(all.body.applications[0].job).toMatchObject({ title: "Python Developer", company: { name: "Acme Tech" } });
    expect((await get("/applications?status=shortlisted")).body.applications).toHaveLength(1);
    expect((await get("/applications?scored=true")).body.applications).toHaveLength(1);
    expect((await get("/applications?scored=false")).body.applications).toHaveLength(1);
    expect((await get("/applications?q=ravi")).body.applications[0].user.email).toBe("ravi@example.com");
    expect((await get("/applications?q=python")).body.applications).toHaveLength(2); // job title match
    expect((await get("/applications?sort=match")).body.applications[0].matchScore).toBe(80);
    expect((await get("/applications?jobId=bad")).body.applications).toHaveLength(0);
    expect((await get("/applications?status=nope")).status).toBe(400);
  });
});

describe("skills catalogue", () => {
  it("creates, rejects duplicates in any capitalisation, edits, exports and deletes", async () => {
    const created = await send("post", "/skills", { name: "Node.js", category: "Backend", aliases: ["nodejs", "NodeJS", "node"] });
    expect(created.status).toBe(201);
    expect(created.body.skill.aliases).toEqual(["nodejs", "node"]); // case-insensitive de-duplication
    expect(created.body.skill.nameKey).toBeUndefined();
    const duplicate = await send("post", "/skills", { name: "node.JS" });
    expect(duplicate.status).toBe(200); // Repeated one-click additions are idempotent.
    expect(duplicate.body.skill._id).toBe(created.body.skill._id);
    expect((await send("post", "/skills", { name: "  " })).status).toBe(400);

    const other = (await send("post", "/skills", { name: "Rust", category: "Programming" })).body.skill;
    expect((await send("put", `/skills/${other._id}`, { name: "NODE.js" })).status).toBe(409);
    expect((await send("put", `/skills/${other._id}`, { name: "RUST", isActive: false })).body.skill).toMatchObject({ name: "RUST", isActive: false });
    expect((await send("put", `/skills/${other._id}`, {})).status).toBe(400);

    const list = await get("/skills?q=node");
    expect(list.body.skills).toHaveLength(1);
    expect(list.body.categories).toEqual([{ category: "Backend", count: 1 }, { category: "Programming", count: 1 }]);
    expect((await get("/skills?active=false")).body.skills).toHaveLength(1);

    const exported = (await get("/skills/export")).body;
    expect(exported.skills).toEqual([{ name: "Node.js", category: "Backend", aliases: ["nodejs", "node"] }]); // inactive Rust left out

    expect((await send("delete", `/skills/${other._id}`)).status).toBe(200);
    expect((await send("delete", `/skills/${other._id}`)).status).toBe(404);
  });
});

describe("contact messages", () => {
  const form = { name: "Sam", email: "Sam@Example.com", subject: "Question", message: "How do I reset my password?" };
  it("accepts public messages with validation and lets an admin triage them", async () => {
    expect((await request(app).post("/api/contact").send({ ...form, message: "short" })).status).toBe(400);
    expect((await request(app).post("/api/contact").send({ ...form, email: "nope" })).status).toBe(400);
    const ok = await request(app).post("/api/contact").send(form);
    expect(ok.status).toBe(201);
    await request(app).post("/api/contact").set(bearer(seeker)).send({ ...form, subject: "From a member" });

    const list = await get("/messages");
    expect(list.body.counts).toMatchObject({ new: 2, read: 0, resolved: 0 });
    const anon = list.body.messages.find((m: { subject: string }) => m.subject === "Question");
    const member = list.body.messages.find((m: { subject: string }) => m.subject === "From a member");
    expect(anon.email).toBe("sam@example.com");
    expect(anon.user).toBeUndefined();
    expect(member.user).toBe(await idOf("asha@example.com"));

    const read = await send("patch", `/messages/${anon._id}`, { status: "read" });
    expect(read.body.message).toMatchObject({ status: "read", handledBy: adminId });
    expect((await get("/messages?status=new")).body.messages).toHaveLength(1);
    expect((await send("patch", `/messages/${anon._id}`, { status: "new" })).body.message.handledBy).toBeUndefined();
    expect((await send("patch", `/messages/${anon._id}`, { status: "bogus" })).status).toBe(400);
    expect((await send("delete", `/messages/${anon._id}`)).status).toBe(200);
    expect((await get("/messages")).body.pagination.total).toBe(1);
  });
});

describe("activity log", () => {
  it("records what happened, who did it, and filters", async () => {
    await postJob("Python Developer");
    const id = await idOf("asha@example.com");
    await send("patch", `/users/${id}/block`, { blocked: true });

    const all = (await get("/activity")).body;
    const actions = all.entries.map((e: { action: string }) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["user_registered", "company_created", "job_created", "user_blocked"]));
    const blockedEntry = all.entries.find((e: { action: string }) => e.action === "user_blocked");
    expect(blockedEntry).toMatchObject({ actorName: "Admin", actorRole: "admin", targetType: "user", targetId: id });
    expect(all.entries[0].action).toBe("user_blocked"); // newest first
    expect(all.actions).toContain("job_moderated");
    expect(JSON.stringify(all)).not.toMatch(/Pass123|passwordHash/);

    expect((await get("/activity?action=job_created")).body.entries).toHaveLength(1);
    expect((await get(`/activity?actor=${adminId}`)).body.entries.every((e: { actorRole: string }) => e.actorRole === "admin")).toBe(true);
    expect((await get("/activity?q=blocked")).body.entries.length).toBeGreaterThan(0);
    expect((await get("/activity?action=nope")).status).toBe(400);
  });

  it("logs logins and a failed log write never breaks the request", async () => {
    const previousLogins = await ActivityLog.countDocuments({ action: "user_login" });
    await request(app).post("/api/auth/login").send({ email: "asha@example.com", password: "Pas123!x" });
    expect((await get("/activity?action=user_login")).body.entries).toHaveLength(previousLogins + 1);
    const spy = vi.spyOn(ActivityLog, "create").mockRejectedValueOnce(new Error("db hiccup"));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await request(app).post("/api/auth/login").send({ email: "asha@example.com", password: "Pas123!x" })).status).toBe(200);
    spy.mockRestore(); quiet.mockRestore();
  });
});

describe("analytics", () => {
  async function seedData() {
    const [a, b] = [await User.findOne({ email: "asha@example.com" }), await User.findOne({ email: "ravi@example.com" })];
    const j1 = (await postJob("Python Developer", { skills: ["Python", "Docker", "python"], category: "Python Developer" })).body.job;
    const j2 = (await postJob("Web Developer", { skills: ["React", "Docker"], category: "Web Developer" })).body.job;
    await postJob("Draft Job", { status: "draft", skills: ["Cobol"] }); // drafts are not "live demand"
    await Application.create({ user: a!._id, job: j1._id, matchScore: 80, matchingSkills: ["Python"], missingSkills: ["Docker"] });
    await Application.create({ user: a!._id, job: j2._id, matchScore: 40, matchingSkills: [], missingSkills: ["React", "Docker"], status: "rejected" });
    await Application.create({ user: b!._id, job: j1._id, status: "shortlisted" }); // not scored: must not count as 0
    for (const [u, score, cat, hash, skills] of [[a!, 90, "Python Developer", "a", ["Python", "SQL"]], [b!, 50, "Data Analyst", "b", ["Python"]]] as const) {
      const r = await Resume.create({ user: u._id, originalName: "cv.pdf", storageKey: "x", sizeBytes: 10, sha256: hash.repeat(64), pageCount: 1, wordCount: 100, hasText: true, isPrimary: true });
      await ResumeAnalysis.create({
        user: u._id, resume: r._id, analyzerVersion: "t", overallScore: score, breakdown: { skills: score, experience: 70, education: 90, projects: 80, keywords: 76, formatting: 85 },
        skills: skills.map((name) => ({ name, category: "Programming", mentions: 1 })), analyzedAt: new Date(),
        category: { predicted: cat, confidence: 0.8, lowConfidence: cat === "Data Analyst", top: [] },
      });
    }
    await AIRecommendation.create({ user: a!._id, generatedAt: new Date(), items: [
      { job: j1._id, matchScore: 90, verdict: "Strong", matchingSkills: ["Python"], missingSkills: ["Docker"] },
      { job: j2._id, matchScore: 50, verdict: "Fit", matchingSkills: [], missingSkills: ["React", "Docker"] },
    ] });
    await AIRecommendation.create({ user: b!._id, generatedAt: new Date(), items: [{ job: j1._id, matchScore: 70, verdict: "Good", matchingSkills: [], missingSkills: ["Docker"] }] });
    await Skill.create({ name: "Python", nameKey: "python", category: "Programming", aliases: [] });
    return { j1, j2 };
  }

  it("computes totals, averages and distributions from the data", async () => {
    await seedData();
    const { body } = await get("/analytics");
    expect(body.totals).toMatchObject({ users: 4, recruiters: 1, jobSeekers: 2, admins: 1, companies: 1, jobs: 3, internships: 0, openListings: 2, applications: 3, resumeAnalyses: 2 });
    expect(body.totals.averageMatchScore).toBe(60); // (80 + 40) / 2: the unscored application is left out, not counted as 0
    expect(body.totals.scoredApplications).toBe(2);
    expect(body.totals.averageResumeScore).toBe(70);
    expect(Object.fromEntries(body.distributions.applicationStatuses.map((s: { label: string; count: number }) => [s.label, s.count]))).toEqual({ applied: 1, rejected: 1, shortlisted: 1 });
    expect(Object.fromEntries(body.distributions.jobCategories.map((s: { label: string; count: number }) => [s.label, s.count]))).toEqual({ "Python Developer": 1, "Web Developer": 1 });
  });

  it("builds zero-filled daily series for the requested window", async () => {
    await seedData();
    const { body } = await get("/analytics?days=7");
    expect(body.trends.days).toBe(7);
    for (const key of ["users", "jobs", "applications"]) expect(body.trends[key]).toHaveLength(7);
    const today = body.trends.users[6];
    expect(today.date).toBe(new Date().toISOString().slice(0, 10));
    expect(today.count).toBe(4);
    expect(body.trends.users.slice(0, 6).every((p: { count: number }) => p.count === 0)).toBe(true);
    expect(body.trends.applications[6].count).toBe(3);
    expect((await get("/analytics?days=3")).status).toBe(400);
  });

  it("ranks skills from resumes, live jobs and stored gaps, and flags skills missing from the catalogue", async () => {
    await seedData();
    const { skills } = (await get("/analytics")).body;
    const row = (list: { label: string; count: number; inCatalog: boolean }[], label: string) => list.find((s) => s.label === label);
    expect(skills.mostCommonOnResumes[0]).toMatchObject({ label: "Python", count: 2, inCatalog: true });
    expect(row(skills.mostCommonOnResumes, "SQL")).toMatchObject({ count: 1, inCatalog: false });
    expect(skills.mostDemandedInJobs[0]).toMatchObject({ label: "Docker", count: 2 });
    expect(row(skills.mostDemandedInJobs, "Python")!.count).toBe(1); // listed twice in one job: counted once
    expect(row(skills.mostDemandedInJobs, "Cobol")).toBeUndefined(); // draft job
    expect(skills.mostMissingInApplications[0]).toMatchObject({ label: "Docker", count: 2 });
    expect(skills.mostMissingInRecommendations[0]).toMatchObject({ label: "Docker", count: 2 }); // once per user
    expect(skills.notInCatalog.map((s: { label: string }) => s.label)).toContain("Docker");
    expect(skills.notInCatalog.map((s: { label: string }) => s.label)).not.toContain("Python");
    expect(skills.capped).toBe(false);
  });

  it("reports AI/ML statistics from stored results only", async () => {
    const { j1 } = await seedData();
    const { ml } = (await get("/analytics")).body;
    expect(ml.resumeScore).toMatchObject({ average: 70, min: 50, max: 90, analysed: 2 });
    expect(ml.resumeScore.distribution).toEqual([{ label: "0-19", count: 0 }, { label: "20-39", count: 0 }, { label: "40-59", count: 1 }, { label: "60-79", count: 0 }, { label: "80-100", count: 1 }]);
    expect(ml.resumeCategories.items.map((c: { label: string }) => c.label).sort()).toEqual(["Data Analyst", "Python Developer"]);
    expect(ml.resumeCategories.lowConfidence).toBe(1);
    expect(ml.matchScore).toMatchObject({ average: 60, scoredApplications: 2 });
    expect(ml.topRecommendedJobs[0]).toMatchObject({ jobId: j1._id, title: "Python Developer", company: "Acme Tech", timesRecommended: 2, averageMatch: 80 });
  });

  it("returns honest empty values, not zeros, when nothing has been scored", async () => {
    const { body } = await get("/analytics");
    expect(body.totals.averageMatchScore).toBeNull();
    expect(body.totals.averageResumeScore).toBeNull();
    expect(body.ml.resumeScore.average).toBeNull();
    expect(body.ml.topRecommendedJobs).toEqual([]);
    expect(body.skills.mostCommonOnResumes).toEqual([]);
  });

  it("shows ML service status, and keeps working when the service is down", async () => {
    let r = await get("/analytics");
    expect(r.body.mlService).toMatchObject({ status: "up", version: "test-1", skillsLoaded: 162, models: ["classifier", "matcher"] });
    mlDown = true;
    r = await get("/analytics");
    expect(r.status).toBe(200);
    expect(r.body.mlService.status).toBe("down");
    const o = await get("/overview");
    expect(o.status).toBe(200);
    expect(o.body.system).toMatchObject({ api: "up", database: "up", mlService: "down" });
  });

  it("overview counts unread messages and returns the latest activity", async () => {
    await request(app).post("/api/contact").send({ name: "Sam", email: "sam@example.com", subject: "Hello there", message: "A question for the team." });
    const company = await Company.findOne({ name: "Acme Tech" });
    const reporter = await User.findOne({ email: "asha@example.com" });
    const recruiterUser = await User.findOne({ email: "rec@example.com" });
    await CompanyVerification.create({ company: company!._id, submittedBy: recruiterUser!._id, status: "pending", documentKey: "private/test.pdf", documentName: "proof.pdf" });
    await ModerationReport.create({ reporter: reporter!._id, targetType: "company", target: company!._id, dedupeWindow: new Date(0), reason: "other", status: "pending" });
    const o = (await get("/overview")).body;
    expect(o.newMessages).toBe(1);
    expect(o.attention).toEqual({ pendingVerifications: 1, unresolvedReports: 1 });
    expect(o.recentActivity.length).toBeGreaterThan(0);
    expect(o.totals.users).toBe(4);
  });
});

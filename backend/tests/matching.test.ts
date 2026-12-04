import fs from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app";
import { registerVerified } from "./helpers/auth";
import { connectDB, disconnectDB } from "../src/config/db";
import { env } from "../src/config/env";
import { Application } from "../src/models/Application";
import { Company } from "../src/models/Company";
import { Job } from "../src/models/Job";
import { Notification } from "../src/models/Notification";
import { Resume } from "../src/models/Resume";
import { ResumeAnalysis } from "../src/models/ResumeAnalysis";
import { ResumeJobMatch } from "../src/models/ResumeJobMatch";
import { User } from "../src/models/User";
import { resumePdf } from "./helpers/pdf";

// The ML service is replaced by a fake fetch: these tests check what Node sends, what it does with the answer, and how it behaves
// when the service is down. The scoring maths itself is covered by the ML service's own tests (ml/tests/test_job_matcher.py).
const app = createApp();
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const signup = async (email: string, role: "job_seeker" | "recruiter") =>
  registerVerified(app, { name: email.split("@")[0], email, password: "Pas123!x", role });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const comp = (score: number | null, weight: number, label: string | null, detail: Record<string, unknown> = {}) => ({ score, weight, effective_weight: score === null ? 0 : weight, label, detail });

const mlMatch = (overrides: Record<string, unknown> = {}) => ({
  match_score: 87,
  verdict: "Strong candidate",
  text_similarity: 0.31,
  matching_skills: ["Python", "MongoDB"],
  missing_skills: ["Docker"],
  missing_skill_details: [{ name: "Docker", category: "Cloud & DevOps", priority: "high" }],
  experience_match: "Good",
  education_match: "Excellent",
  components: {
    text: comp(88.6, 0.35, "Good", { cosine_similarity: 0.31 }), skills: comp(66.7, 0.35, "Fair"), experience: comp(90, 0.1, "Good"),
    education: comp(100, 0.1, "Excellent"), preferences: comp(null, 0.1, null),
  },
  explanations: ["Has 2 of the 3 skills this job asks for or mentions."],
  model_version: "job-match-tfidf-cosine-1",
  ...overrides,
});

let seeker: string, seeker2: string, recruiter: string, recruiter2: string, jobId: string, seekerId: string, resumeId: string;
let fetchMock: ReturnType<typeof vi.spyOn>;
let mlCalls: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[];
let respond: () => Response | Promise<Response>;

const upload = (token: string, seed: string) => request(app).post("/api/resumes").set(bearer(token)).attach("resume", resumePdf(seed), { filename: `${seed}.pdf`, contentType: "application/pdf" });
const analysisFor = (user: string, resume: string, over: Record<string, unknown> = {}) => ResumeAnalysis.create({
  user, resume, analyzerVersion: "rules-1", overallScore: 80, breakdown: { skills: 80, experience: 80, education: 80, projects: 80, keywords: 80, formatting: 80 },
  skills: [{ name: "Python", category: "Programming", mentions: 3 }, { name: "MongoDB", category: "Database", mentions: 1 }],
  experience: { totalYears: 2.5, hasSection: true, entries: [{ text: "Developer, Acme", start: "2022-01", end: "present", months: 30 }] },
  education: { highestLevel: "bachelors", entries: [{ degree: "BCA", level: "bachelors" }] }, certifications: ["AWS Cloud Practitioner"],
  analyzedAt: new Date(), ...over,
});
const getMatch = (token = seeker, id = jobId, q = "") => request(app).get(`/api/jobs/${id}/match${q}`).set(bearer(token));
const apply = (token = seeker, body: object = { jobId }) => request(app).post("/api/applications").set(bearer(token)).send(body);

beforeAll(async () => {
  await connectDB();
  await Application.init();
  await Resume.init().catch((e) => { if (!/partialFilterExpression/.test(String(e))) throw e; });
  await ResumeJobMatch.init();
});
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); fs.rmSync(env.UPLOAD_DIR, { recursive: true, force: true }); });
beforeEach(async () => {
  await Promise.all([User, Company, Job, Application, Notification, Resume, ResumeAnalysis, ResumeJobMatch].map((m) => m.deleteMany({})));
  [seeker, seeker2, recruiter, recruiter2] = [
    await signup("asha@example.com", "job_seeker"), await signup("ravi@example.com", "job_seeker"),
    await signup("rec@example.com", "recruiter"), await signup("rec2@example.com", "recruiter"),
  ];
  seekerId = String((await User.findOne({ email: "asha@example.com" }))!._id);
  await request(app).post("/api/companies").set(bearer(recruiter)).send({ name: "Acme Tech" });
  jobId = (await request(app).post("/api/jobs").set(bearer(recruiter)).send({
    title: "Python Developer", description: "Build backend services with Python and MongoDB for our product, deploy with Docker.",
    requirements: "2+ years with Python.", type: "full_time", location: "Ahmedabad", skills: ["Python", "MongoDB", "Docker"], status: "published",
    experienceLevel: "junior", minExperienceYears: 2, educationLevel: "bachelors",
  })).body.job._id;

  mlCalls = [];
  respond = () => json(mlMatch());
  const real = globalThis.fetch;
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (!url.startsWith(env.ML_SERVICE_URL)) return real(input, init);
    if (url.endsWith("/ml/match-job")) {
      mlCalls.push({ url, headers: init?.headers as Record<string, string>, body: JSON.parse(String(init?.body)) });
      return respond();
    }
    return json({ detail: "not found" }, 404);
  });
});
afterEach(() => { fetchMock.mockRestore(); });

describe("GET /api/jobs/:id/match", () => {
  it("scores the candidate's profile and analysed resume against the job through the ML service", async () => {
    await request(app).put("/api/users/me").set(bearer(seeker)).send({
      headline: "Backend developer", skills: ["Python", "Flask"], location: "Ahmedabad",
      education: [{ institution: "Gujarat University", degree: "BCA" }], preferences: { jobTypes: ["full_time"], locations: ["Ahmedabad"] },
    });
    resumeId = (await upload(seeker, "one")).body.resume._id;
    await analysisFor(seekerId, resumeId);

    const res = await getMatch();
    expect(res.status).toBe(200);
    expect(res.body.match).toMatchObject({
      matchScore: 87, verdict: "Strong candidate", textSimilarity: 0.31, matchingSkills: ["Python", "MongoDB"], missingSkills: ["Docker"],
      experienceMatch: "Good", educationMatch: "Excellent", modelVersion: "job-match-tfidf-cosine-1",
    });
    expect(res.body.match.missingSkillDetails[0]).toEqual({ name: "Docker", category: "Cloud & DevOps", priority: "high" });
    expect(res.body.match.components.skills).toMatchObject({ score: 66.7, effectiveWeight: 0.35, label: "Fair" });
    expect(res.body.match.components.preferences.score).toBeNull();
    expect(res.body.basis).toMatchObject({ resumeAnalyzed: true, resume: { id: resumeId } });

    expect(mlCalls).toHaveLength(1);
    const { url, headers, body } = mlCalls[0];
    expect(url).toBe(`${env.ML_SERVICE_URL}/ml/match-job`);
    expect(headers["X-Service-Token"]).toBe("test-ml-token");
    // job side comes from the job, candidate side from the profile AND the analysis
    expect(body).toMatchObject({
      job_title: "Python Developer", job_skills: ["Python", "MongoDB", "Docker"], job_min_years: 2, job_experience_level: "junior", job_education_level: "bachelors",
      job_location: "Ahmedabad", job_type: "full_time", job_is_remote: false,
      user_skills: ["Python", "Flask", "MongoDB"], user_experience_years: 2.5, user_education_level: "bachelors",
      user_location: "Ahmedabad", user_preferred_locations: ["Ahmedabad"], user_preferred_job_types: ["full_time"],
    });
    expect(String(body.resume_text)).toContain("Backend developer");
    expect(String(body.resume_text)).toContain("AWS Cloud Practitioner");
  });

  it("works from the profile alone and says what it could not use", async () => {
    await request(app).put("/api/users/me").set(bearer(seeker)).send({ skills: ["Python"] });
    const res = await getMatch();
    expect(res.status).toBe(200);
    expect(res.body.basis.resumeAnalyzed).toBe(false);
    expect(res.body.basis.notes.join(" ")).toMatch(/profile only/i);
    expect(res.body.basis.notes.join(" ")).toMatch(/experience/i);
    expect(mlCalls[0].body.user_experience_years).toBeUndefined(); // unknown is not sent as zero
    expect(mlCalls[0].body.user_education_level).toBeUndefined();
  });

  it("uses the chosen resume, and only one of the candidate's own", async () => {
    await request(app).put("/api/users/me").set(bearer(seeker)).send({ skills: ["Python"] });
    const first = (await upload(seeker, "one")).body.resume._id;
    const second = (await upload(seeker, "two")).body.resume._id;
    await analysisFor(seekerId, second, { skills: [{ name: "Rust", category: "Programming", mentions: 2 }] });
    expect((await getMatch()).body.basis.resume.id).toBe(first); // primary by default
    const chosen = await getMatch(seeker, jobId, `?resumeId=${second}`);
    expect(chosen.body.basis.resume.id).toBe(second);
    expect(mlCalls[1].body.user_skills).toEqual(["Python", "Rust"]);
    const theirs = (await upload(seeker2, "three")).body.resume._id;
    expect((await getMatch(seeker, jobId, `?resumeId=${theirs}`)).status).toBe(404);
    expect((await getMatch(seeker, jobId, "?resumeId=nope")).status).toBe(400);
  });

  it("asks for profile data instead of scoring an empty candidate", async () => {
    const res = await getMatch();
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual({ code: "NO_CANDIDATE_DATA" });
    expect(mlCalls).toHaveLength(0);
  });

  it("is for logged-in job seekers and live jobs only", async () => {
    await request(app).put("/api/users/me").set(bearer(seeker)).send({ skills: ["Python"] });
    expect((await request(app).get(`/api/jobs/${jobId}/match`)).status).toBe(401);
    expect((await getMatch(recruiter)).status).toBe(403);
    expect((await getMatch(seeker, "not-an-id")).status).toBe(404);
    await Job.updateOne({ _id: jobId }, { isBlocked: true });
    expect((await getMatch()).status).toBe(404);
    await Job.updateOne({ _id: jobId }, { isBlocked: false, status: "draft" });
    expect((await getMatch()).status).toBe(404);
    expect(mlCalls).toHaveLength(0);
  });

  it("returns 'AI service temporarily unavailable.' when the ML service is down, and the job page still loads", async () => {
    await request(app).put("/api/users/me").set(bearer(seeker)).send({ skills: ["Python"] });
    respond = () => { throw new TypeError("fetch failed"); };
    const res = await getMatch();
    expect(res.status).toBe(503);
    expect(res.body.message).toBe("AI service temporarily unavailable.");
    expect((await request(app).get(`/api/jobs/${jobId}`).set(bearer(seeker))).status).toBe(200);
  });

  it("treats a slow, failing or garbled ML answer as unavailable instead of crashing", async () => {
    await request(app).put("/api/users/me").set(bearer(seeker)).send({ skills: ["Python"] });
    respond = () => json({ detail: "boom" }, 500);
    expect((await getMatch()).status).toBe(503);
    respond = () => json({ detail: "bad token" }, 401);
    expect((await getMatch()).status).toBe(503);
    respond = () => json({ match_score: 250, verdict: "x" }); // fails validation: never written anywhere
    expect((await getMatch()).status).toBe(502);
  });
});

describe("saved resume-to-job match", () => {
  const savedMatch = (token: string, resume: string) => request(app).post(`/api/jobs/${jobId}/resume-match`).set(bearer(token)).send({ resumeId: resume });

  it("analyzes the selected owned resume, persists one private explainable result, and detects changed inputs", async () => {
    await request(app).put("/api/users/me").set(bearer(seeker)).send({ skills: ["Python"] });
    resumeId = (await upload(seeker, "saved-match")).body.resume._id;
    await analysisFor(seekerId, resumeId);

    const created = await savedMatch(seeker, resumeId);
    expect(created.status).toBe(200);
    expect(created.body.result).toMatchObject({
      match: { matchScore: 87, matchingSkills: ["Python", "MongoDB"], missingSkills: ["Docker"], experienceMatch: "Good", educationMatch: "Excellent" },
      basis: { resume: { id: resumeId }, resumeAnalyzed: true }, stale: false,
    });
    expect(created.body.result.resume_text).toBeUndefined();
    expect(created.body.result.inputHash).toBeUndefined();
    expect(await ResumeJobMatch.countDocuments({ user: seekerId, resume: resumeId, job: jobId })).toBe(1);

    const loaded = await request(app).get(`/api/jobs/${jobId}/resume-match?resumeId=${resumeId}`).set(bearer(seeker));
    expect(loaded.status).toBe(200);
    expect(loaded.body.result.stale).toBe(false);
    expect(loaded.headers["cache-control"]).toContain("no-store");

    await Job.updateOne({ _id: jobId }, { $set: { skills: ["Python", "MongoDB", "Docker", "Kubernetes"] } });
    const changed = await request(app).get(`/api/jobs/${jobId}/resume-match?resumeId=${resumeId}`).set(bearer(seeker));
    expect(changed.body.result.stale).toBe(true);
    expect(changed.body.result.match.matchScore).toBe(87); // old result remains visible until refreshed
  });

  it("requires authentication, an owned resume, and a saved resume analysis", async () => {
    const own = (await upload(seeker, "not-analyzed")).body.resume._id;
    const theirs = (await upload(seeker2, "other-owner")).body.resume._id;
    expect((await request(app).post(`/api/jobs/${jobId}/resume-match`).send({ resumeId: own })).status).toBe(401);
    expect((await savedMatch(seeker, "not-an-object-id")).status).toBe(400);
    expect((await savedMatch(seeker, theirs)).status).toBe(404);
    expect((await savedMatch(seeker, own)).status).toBe(409);
    expect(await ResumeJobMatch.countDocuments()).toBe(0);
  });

  it("keeps one result when simultaneous match requests race to create the same user/resume/job tuple", async () => {
    await request(app).put("/api/users/me").set(bearer(seeker)).send({ skills: ["Python"] });
    resumeId = (await upload(seeker, "parallel-match")).body.resume._id;
    await analysisFor(seekerId, resumeId);
    const responses = await Promise.all([savedMatch(seeker, resumeId), savedMatch(seeker, resumeId)]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(await ResumeJobMatch.countDocuments({ user: seekerId, resume: resumeId, job: jobId })).toBe(1);
  });

  it("does not expose saved matches to other roles or for hidden jobs", async () => {
    await request(app).put("/api/users/me").set(bearer(seeker)).send({ skills: ["Python"] });
    resumeId = (await upload(seeker, "private-match")).body.resume._id;
    await analysisFor(seekerId, resumeId);
    expect((await savedMatch(seeker, resumeId)).status).toBe(200);
    expect((await request(app).get(`/api/jobs/${jobId}/resume-match?resumeId=${resumeId}`).set(bearer(recruiter))).status).toBe(403);
    await Job.updateOne({ _id: jobId }, { $set: { status: "closed" } });
    expect((await request(app).get(`/api/jobs/${jobId}/resume-match?resumeId=${resumeId}`).set(bearer(seeker))).status).toBe(404);
  });
});

describe("applying with a match score", () => {
  it("stores the score, the matching and missing skills and the breakdown, and tells the recruiter", async () => {
    await request(app).put("/api/users/me").set(bearer(seeker)).send({ skills: ["Python"] });
    resumeId = (await upload(seeker, "one")).body.resume._id;
    await analysisFor(seekerId, resumeId);

    const res = await apply();
    expect(res.status).toBe(201);
    expect(res.body.application).toMatchObject({ matchScore: 87, matchingSkills: ["Python", "MongoDB"], missingSkills: ["Docker"] });
    expect(res.body.application.matchDetails).toMatchObject({ verdict: "Strong candidate", experienceMatch: "Good", educationMatch: "Excellent", basis: { resumeAnalyzed: true } });
    expect(res.body.application.matchDetails.components.skills).toMatchObject({ score: 66.7, label: "Fair" });
    expect(mlCalls[0].body.user_skills).toEqual(["Python", "MongoDB"]);

    const stored = await Application.findOne().lean();
    expect(stored?.matchScore).toBe(87);
    const note = (await request(app).get("/api/notifications").set(bearer(recruiter))).body.notifications[0];
    expect(note.type).toBe("new_application");
    expect(note.message).toContain("AI match 87%");
  });

  it("still saves the application, with no score, when the ML service is down", async () => {
    await request(app).put("/api/users/me").set(bearer(seeker)).send({ skills: ["Python"] });
    respond = () => { throw new TypeError("fetch failed"); };
    const res = await apply();
    expect(res.status).toBe(201);
    expect(res.body.application.matchScore).toBeUndefined();
    expect(res.body.application.matchingSkills).toEqual([]);
    const note = (await request(app).get("/api/notifications").set(bearer(recruiter))).body.notifications[0];
    expect(note.message).not.toContain("AI match");
  });

  it("applies without a score when the candidate has nothing to score yet (and never calls the ML service)", async () => {
    const res = await apply();
    expect(res.status).toBe(201);
    expect(res.body.application.matchScore).toBeUndefined();
    expect(mlCalls).toHaveLength(0);
  });

  it("still blocks a duplicate application", async () => {
    await request(app).put("/api/users/me").set(bearer(seeker)).send({ skills: ["Python"] });
    expect((await apply()).status).toBe(201);
    expect((await apply()).status).toBe(409);
  });
});

describe("recruiter views", () => {
  const seedApplications = async () => {
    await request(app).put("/api/users/me").set(bearer(seeker)).send({ skills: ["Python"] });
    await request(app).put("/api/users/me").set(bearer(seeker2)).send({ skills: ["Excel"] });
    respond = () => json(mlMatch({ match_score: 35, verdict: "Partial fit" }));
    await apply(seeker);
    respond = () => json(mlMatch({ match_score: 91 }));
    await apply(seeker2);
    respond = () => { throw new TypeError("fetch failed"); };
    const seeker3 = await signup("neha@example.com", "job_seeker");
    await request(app).put("/api/users/me").set(bearer(seeker3)).send({ skills: ["Java"] });
    await apply(seeker3);
  };

  it("can list applications best match first, with unscored ones last", async () => {
    await seedApplications();
    const byMatch = await request(app).get("/api/applications/received?sort=match").set(bearer(recruiter));
    expect(byMatch.body.applications.map((a: { matchScore?: number }) => a.matchScore)).toEqual([91, 35, undefined]);
    const recent = await request(app).get("/api/applications/received").set(bearer(recruiter));
    expect(recent.body.applications).toHaveLength(3);
    expect((await request(app).get("/api/applications/received?sort=bogus").set(bearer(recruiter))).status).toBe(400);
  });

  it("lets the owning recruiter re-score an application that has no score, and nobody else", async () => {
    await seedApplications();
    const unscored = (await Application.findOne({ matchScore: { $exists: false } }))!;
    respond = () => json(mlMatch({ match_score: 64, verdict: "Good fit" }));

    expect((await request(app).post(`/api/applications/${unscored.id}/rescore`).set(bearer(seeker))).status).toBe(403); // applicants can't re-score themselves
    expect((await request(app).post(`/api/applications/${unscored.id}/rescore`).set(bearer(recruiter2))).status).toBe(404);
    expect((await request(app).post(`/api/applications/${unscored.id}/rescore`)).status).toBe(401);

    const res = await request(app).post(`/api/applications/${unscored.id}/rescore`).set(bearer(recruiter));
    expect(res.status).toBe(200);
    expect(res.body.application.matchScore).toBe(64);
    expect(res.body.application.matchDetails.verdict).toBe("Good fit");
    expect((await Application.findById(unscored.id))?.matchScore).toBe(64);
  });

  it("reports 503 on re-score when the ML service is down, and keeps the old score", async () => {
    await seedApplications();
    const scored = (await Application.findOne({ matchScore: 91 }))!;
    respond = () => { throw new TypeError("fetch failed"); };
    const res = await request(app).post(`/api/applications/${scored.id}/rescore`).set(bearer(recruiter));
    expect(res.status).toBe(503);
    expect(res.body.message).toBe("AI service temporarily unavailable.");
    expect((await Application.findById(scored.id))?.matchScore).toBe(91);
  });
});

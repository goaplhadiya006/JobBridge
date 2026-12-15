import fs from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app";
import { registerVerified } from "./helpers/auth";
import { connectDB, disconnectDB } from "../src/config/db";
import { env } from "../src/config/env";
import { Application } from "../src/models/Application";
import { Resume } from "../src/models/Resume";
import { ResumeAnalysis } from "../src/models/ResumeAnalysis";
import { User } from "../src/models/User";
import { makePdf, resumePdf } from "./helpers/pdf";

// The ML service is replaced by a fake fetch: these tests check how Node talks to it and what Node does with the answer.
// Real Node -> Python behaviour is covered by the ML service's own tests and by the manual check in the README.
const app = createApp();
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const signup = async (email: string, role: "job_seeker" | "recruiter") =>
  registerVerified(app, { name: email.split("@")[0], email, password: "Pas123!x", role });
const upload = (token: string, buf: Buffer) => request(app).post("/api/resumes").set(bearer(token)).attach("resume", buf, { filename: "cv.pdf", contentType: "application/pdf" });

const mlResult = (overrides: Record<string, unknown> = {}) => ({
  analyzer_version: "rules-1",
  contact: { name: "Asha Patel", email: "asha@example.com", phone: "+91 98765 43210", linkedin: null, github: "github.com/asha" },
  skills: [{ name: "Python", category: "Programming", mentions: 4 }, { name: "MongoDB", category: "Database", mentions: 2 }],
  education: { highest_level: "bachelors", entries: [{ degree: "BCA", level: "bachelors", field: null, institution: "Gujarat University", year: 2021 }] },
  experience: { total_years: 2.5, has_section: true, entries: [{ text: "Developer, Acme", start: "2022-01", end: "present", months: 30 }] },
  projects: [{ title: "JobBridge", words: 28, technologies: ["Python", "MongoDB"], has_metric: true }],
  certifications: ["AWS Cloud Practitioner"],
  category: { predicted: "Python Developer", confidence: 0.91, low_confidence: false, top: [{ label: "Python Developer", probability: 0.91 }, { label: "Web Developer", probability: 0.05 }, { label: "Data Scientist", probability: 0.02 }], evidence: ["python", "mongodb"], model_version: "resume-clf-tfidf-lr-1" },
  keywords: { action_verbs: ["built", "designed"], metrics_count: 3 },
  sections_found: ["skills", "experience", "education", "projects"],
  stats: { page_count: 1, word_count: 320, bullet_count: 8 },
  score: { overall: 81.6, breakdown: { skills: 85, experience: 78, education: 90, projects: 80, keywords: 76, formatting: 85 }, weights: {} },
  strengths: ["Broad skill set"], weaknesses: ["No cloud or DevOps skills detected"], suggestions: ["Learn Docker"],
  ...overrides,
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let seeker: string, seeker2: string, recruiter: string, resumeId: string;
let fetchMock: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
  await connectDB();
  await Resume.init().catch((e) => { if (!/partialFilterExpression/.test(String(e))) throw e; });
  await ResumeAnalysis.init();
});
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); fs.rmSync(env.UPLOAD_DIR, { recursive: true, force: true }); });
beforeEach(async () => {
  await Promise.all([User, Resume, ResumeAnalysis, Application].map((m) => m.deleteMany({})));
  [seeker, seeker2, recruiter] = [await signup("asha@example.com", "job_seeker"), await signup("ravi@example.com", "job_seeker"), await signup("rec@example.com", "recruiter")];
  resumeId = (await upload(seeker, resumePdf("analysis"))).body.resume._id;
  const real = globalThis.fetch;
  // Only the ML host is faked; anything else would hit the network, which a test must never do.
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (!url.startsWith(env.ML_SERVICE_URL)) return real(input, init);
    if (url.endsWith("/ml/analyze-resume")) return json(mlResult());
    if (url.endsWith("/ml/health")) return json({ status: "ok", version: "0.6.0", skills_loaded: 162, models: {} });
    return json({ detail: "not found" }, 404);
  });
});
afterEach(() => { fetchMock.mockRestore(); });

const analyze = (token = seeker, id = resumeId) => request(app).post(`/api/resumes/${id}/analyze`).set(bearer(token));

describe("analysing a resume", () => {
  it("sends the stored PDF to the ML service with the shared token and saves the structured result", async () => {
    const res = await analyze();
    expect(res.status).toBe(200);
    expect(res.body.analysis).toMatchObject({ overallScore: 82, analyzerVersion: "rules-1" });
    expect(res.body.analysis.breakdown).toEqual({ skills: 85, experience: 78, education: 90, projects: 80, keywords: 76, formatting: 85 });
    expect(res.body.analysis.skills.map((s: { name: string }) => s.name)).toEqual(["Python", "MongoDB"]);
    expect(res.body.analysis.education.highestLevel).toBe("bachelors");
    expect(res.body.analysis.projects[0].hasMetric).toBe(true);

    const [url, init] = fetchMock.mock.calls.find((c) => String(c[0]).endsWith("/ml/analyze-resume"))!;
    expect(String(url)).toBe(`${env.ML_SERVICE_URL}/ml/analyze-resume`);
    expect((init!.headers as Record<string, string>)["X-Service-Token"]).toBe("test-ml-token");
    const file = (init!.body as FormData).get("file") as Blob;
    expect(file.type).toBe("application/pdf");
    expect(file.size).toBeGreaterThan(100);

    expect(await ResumeAnalysis.countDocuments()).toBe(1);
  });

  it("re-analysing replaces the stored analysis instead of adding another", async () => {
    await analyze();
    fetchMock.mockImplementationOnce(async () => json(mlResult({ score: { overall: 60, breakdown: { skills: 60, experience: 60, education: 60, projects: 60, keywords: 60, formatting: 60 }, weights: {} } })));
    const second = await analyze();
    expect(second.body.analysis.overallScore).toBe(60);
    expect(await ResumeAnalysis.countDocuments()).toBe(1);
  });

  it("stores the predicted category, and drops a stale one when the classifier is unavailable on re-analysis", async () => {
    const first = await analyze();
    expect(first.body.analysis.category).toMatchObject({ predicted: "Python Developer", confidence: 0.91, lowConfidence: false, modelVersion: "resume-clf-tfidf-lr-1" });
    expect(first.body.analysis.category.top).toHaveLength(3);
    fetchMock.mockImplementationOnce(async () => json(mlResult({ category: null })));
    const second = await analyze();
    expect(second.status).toBe(200);
    expect(second.body.analysis.category).toBeUndefined();
    expect((await ResumeAnalysis.findOne().lean())?.category).toBeUndefined();
  });

  it("lets the owner read it back, and lists the score next to each resume", async () => {
    expect((await request(app).get(`/api/resumes/${resumeId}/analysis`).set(bearer(seeker))).body.analysis).toBeNull();
    await analyze();
    const got = await request(app).get(`/api/resumes/${resumeId}/analysis`).set(bearer(seeker));
    expect(got.body.analysis.overallScore).toBe(82);
    const list = await request(app).get("/api/resumes/mine").set(bearer(seeker));
    expect(list.body.analysisByResume[resumeId].overallScore).toBe(82);
  });

  it("is private to the owner and to job seekers", async () => {
    await analyze();
    expect((await analyze(seeker2)).status).toBe(404);
    expect((await request(app).get(`/api/resumes/${resumeId}/analysis`).set(bearer(seeker2))).status).toBe(404);
    expect((await analyze(recruiter)).status).toBe(403);
    expect((await request(app).post(`/api/resumes/${resumeId}/analyze`)).status).toBe(401);
    expect((await analyze(seeker, "not-an-id")).status).toBe(404);
  });

  it("does not call the ML service for a scanned PDF and explains why", async () => {
    const scanned = (await upload(seeker, makePdf(["Hi"]))).body.resume._id;
    const res = await analyze(seeker, scanned);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/scanned/i);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).endsWith("/ml/analyze-resume"))).toBe(false);
  });

  it("deletes the analysis together with the resume", async () => {
    await analyze();
    await request(app).delete(`/api/resumes/${resumeId}`).set(bearer(seeker));
    expect(await ResumeAnalysis.countDocuments()).toBe(0);
  });
});

describe("when the ML service misbehaves", () => {
  const down = () => fetchMock.mockImplementation(async (input) => { if (String(input).startsWith(env.ML_SERVICE_URL)) throw new TypeError("fetch failed"); throw new Error("unexpected network call"); });

  it("returns a clean 503 when it is unreachable, saves nothing, and the rest of the portal keeps working", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    down();
    const res = await analyze();
    expect(res.status).toBe(503);
    expect(res.body.message).toBe("AI service temporarily unavailable.");
    expect(await ResumeAnalysis.countDocuments()).toBe(0);
    expect((await request(app).get("/api/jobs")).status).toBe(200);
    expect((await request(app).get("/api/resumes/mine").set(bearer(seeker))).status).toBe(200);
    quiet.mockRestore();
  });

  it("maps ML 5xx and credential errors to the same friendly 503", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const status of [500, 502, 401, 403]) {
      fetchMock.mockImplementationOnce(async () => json({ detail: status === 401 || status === 403 ? env.ML_SERVICE_TOKEN : "boom" }, status));
      const res = await analyze();
      expect(res.status).toBe(503);
      expect(res.body.message).toBe("AI service temporarily unavailable.");
      expect(JSON.stringify(res.body)).not.toContain(env.ML_SERVICE_TOKEN);
    }
    expect(JSON.stringify(errors.mock.calls)).not.toContain(env.ML_SERVICE_TOKEN);
    errors.mockRestore();
  });

  it("passes on readable 4xx messages about the file itself", async () => {
    fetchMock.mockImplementationOnce(async () => json({ detail: "The PDF is password-protected.", code: "encrypted" }, 422));
    const res = await analyze();
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("The PDF is password-protected.");
  });

  it("rejects a malformed ML response instead of storing it", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    fetchMock.mockImplementationOnce(async () => json({ score: { overall: 500 } }));
    const res = await analyze();
    expect(res.status).toBe(502);
    expect(await ResumeAnalysis.countDocuments()).toBe(0);
    quiet.mockRestore();
  });

  it("reports ML status in /api/health without failing when it is down", async () => {
    const up = await request(app).get("/api/health");
    expect(up.body).toMatchObject({ api: "up", mlService: "up", ml: { version: "0.6.0", skillsLoaded: 162 } });
    down();
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ database: "up", mlService: "down", mlDetail: "AI service temporarily unavailable." });
  });
});

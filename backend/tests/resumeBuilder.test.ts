import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app";
import { connectDB, disconnectDB } from "../src/config/db";
import { ResumeBuilderVersion, RESUME_SECTIONS } from "../src/models/ResumeBuilderVersion";
import { Notification } from "../src/models/Notification";
import { User } from "../src/models/User";
import { registerVerified } from "./helpers/auth";
import { blankContent } from "./helpers/resumeBuilder";

const app = createApp();
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const signup = (email: string, role: "job_seeker" | "recruiter" = "job_seeker") => registerVerified(app, { name: email.split("@")[0], email, password: "Pas123!x", role });
const payload = (name: string, content = blankContent()) => ({ name, content, template: "classic", sectionOrder: [...RESUME_SECTIONS] });
const providerJson = (value: unknown) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) } }] }), { headers: { "Content-Type": "application/json" } });

let owner: string, other: string, recruiter: string;
let fetchMock: ReturnType<typeof vi.spyOn>;
let providerRequest: { messages: { role: string; content: string }[] } | undefined;

beforeAll(async () => { await connectDB(); await ResumeBuilderVersion.init(); });
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); });
beforeEach(async () => {
  await Promise.all([User, ResumeBuilderVersion, Notification].map((model) => model.deleteMany({})));
  [owner, other, recruiter] = await Promise.all([signup("builder@example.com"), signup("builder-other@example.com"), signup("builder-recruiter@example.com", "recruiter")]);
  providerRequest = undefined;
  vi.stubEnv("OPENAI_API_KEY", "test-only-secret");
  const realFetch = globalThis.fetch;
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (!String(input).startsWith("https://api.openai.com/")) return realFetch(input, init);
    providerRequest = JSON.parse(String(init?.body)) as typeof providerRequest;
    return providerJson({ rewrite: "Improved wording using only supplied facts.", notes: ["Check every detail before use."] });
  });
});
afterEach(() => { fetchMock.mockRestore(); vi.unstubAllEnvs(); });

describe("private resume builder API", () => {
  it("persists named versions and owner-only data while preserving original content on edits", async () => {
    const content = blankContent(); content.contact.fullName = "Asha Example"; content.summary = "Original statement";
    const created = await request(app).post("/api/resume-builder").set(bearer(owner)).send(payload("Backend CV", content));
    expect(created.status).toBe(201);
    expect(created.headers["cache-control"]).toContain("no-store");
    expect(created.body.version.user).toBeUndefined();
    const id = created.body.version._id as string;
    const next = structuredClone(content); next.summary = "Edited statement";
    const updated = await request(app).put(`/api/resume-builder/${id}`).set(bearer(owner)).send(payload("Backend CV", next));
    expect(updated.status).toBe(200);
    expect(updated.body.version.content.summary).toBe("Edited statement");
    expect(updated.body.version.originalContent.summary).toBe("Original statement");
    expect((await request(app).get(`/api/resume-builder/${id}`).set(bearer(other))).status).toBe(404);
    expect((await request(app).get(`/api/resume-builder/${id}`).set(bearer(owner))).body.version.originalContent.summary).toBe("Original statement");
    const list = await request(app).get("/api/resume-builder").set(bearer(owner));
    expect(list.body.versions).toHaveLength(1);
    expect(list.body.versions[0].content).toBeUndefined();
    expect((await request(app).get("/api/resume-builder").set(bearer(other))).body.versions).toHaveLength(0);
  });

  it("validates resume fields and limits builder access to candidates", async () => {
    const invalid = blankContent(); invalid.contact.email = "not-an-email";
    expect((await request(app).post("/api/resume-builder").set(bearer(owner)).send(payload("Invalid", invalid))).status).toBe(400);
    expect((await request(app).post("/api/resume-builder").send(payload("Anonymous"))).status).toBe(401);
    expect((await request(app).post("/api/resume-builder").set(bearer(recruiter)).send(payload("Recruiter"))).status).toBe(403);
  });

  it("returns an authenticated print document with safe HTML and configured template", async () => {
    const content = blankContent(); content.contact.fullName = "<script>name</script>"; content.summary = "Built a service";
    const created = await request(app).post("/api/resume-builder").set(bearer(owner)).send({ ...payload("Print", content), template: "modern" });
    const id = created.body.version._id as string;
    const printed = await request(app).get(`/api/resume-builder/${id}/print`).set(bearer(owner));
    expect(printed.status).toBe(200);
    expect(printed.headers["content-type"]).toContain("text/html");
    expect(printed.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(printed.text).toContain("resume modern");
    expect(printed.text).toContain("&lt;script&gt;name&lt;/script&gt;");
    expect(printed.text).not.toContain("<script>");
    expect((await request(app).get(`/api/resume-builder/${id}/print`).set(bearer(other))).status).toBe(404);
  });

  it("only proposes an AI rewrite and sends only selected text plus job description", async () => {
    const content = blankContent(); content.contact.email = "private@example.com";
    const created = await request(app).post("/api/resume-builder").set(bearer(owner)).send(payload("AI test", content));
    const id = created.body.version._id as string;
    const result = await request(app).post(`/api/resume-builder/${id}/improve`).set(bearer(owner)).send({ text: "Created a small reporting tool.", jobDescription: "Build data reports using Python." });
    expect(result.status).toBe(200);
    expect(result.body.suggestion.rewrite).toBe("Improved wording using only supplied facts.");
    const providerText = providerRequest?.messages.map((message) => message.content).join(" ") ?? "";
    expect(providerText).toContain("Created a small reporting tool.");
    expect(providerText).toContain("Build data reports using Python.");
    expect(providerText).not.toContain("private@example.com");
    const saved = await request(app).get(`/api/resume-builder/${id}`).set(bearer(owner));
    expect(saved.body.version.content.summary).toBe("");
  });
});

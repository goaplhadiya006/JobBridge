import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// SMTP is switched on for this file only (env.ts reads process.env when it is first imported), and Nodemailer is replaced by a fake.
const sendMail = vi.hoisted(() => vi.fn());
vi.hoisted(() => { process.env.SMTP_HOST = "smtp.test"; process.env.SMTP_USER = "mailer@jobbridge.test"; process.env.SMTP_PASSWORD = "x"; process.env.SMTP_FROM = "JobBridge <mailer@jobbridge.test>"; });
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail }) } }));

import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app";
import { connectDB, disconnectDB } from "../src/config/db";
import { Application } from "../src/models/Application";
import { Company } from "../src/models/Company";
import { Job } from "../src/models/Job";
import { User } from "../src/models/User";
import { sendMail as send, sendStatusEmail } from "../src/services/mailer";
import { signToken } from "../src/utils/jwt";
import { registerVerified } from "./helpers/auth";

const app = createApp();
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const signup = async (name: string, email: string, role: "job_seeker" | "recruiter") =>
  registerVerified(app, { name, email, password: "Pas123!x", role });
const sentTo = (to: string) => sendMail.mock.calls.map((c) => c[0] as { to: string; subject: string; text: string; html: string; from: string }).filter((m) => m.to === to);

beforeAll(connectDB);
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); });
beforeEach(async () => {
  sendMail.mockReset(); sendMail.mockResolvedValue({});
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed")); // the ML service is not part of these tests
  await Promise.all([User, Company, Job, Application].map((m) => m.deleteMany({})));
});

describe("email", () => {
  it("sends a verification email on registration, from the configured sender", async () => {
    await signup("Asha", "asha@example.com", "job_seeker");
    await vi.waitFor(() => expect(sentTo("asha@example.com")).toHaveLength(1));
    const m = sentTo("asha@example.com")[0];
    expect(m.subject).toBe("Verify your JobBridge email address");
    expect(m.from).toBe("JobBridge <mailer@jobbridge.test>");
    expect(m.text).toContain("Hi Asha");
    expect(m.html).toContain("Verify email address");
    expect(m.text).toContain("verify-email#token=");
    expect(m.text).toContain("http://localhost:5173/verify-email#token=");
  });

  it("emails the applicant, the recruiter and (for real status changes) the applicant again", async () => {
    const rec = await signup("Rec", "rec@example.com", "recruiter");
    const seeker = await signup("Asha", "asha@example.com", "job_seeker");
    await request(app).post("/api/companies").set(bearer(rec)).send({ name: "Acme Tech" });
    const job = (await request(app).post("/api/jobs").set(bearer(rec)).send({ title: "Python Developer", description: "Build things for our product team every day.", type: "full_time", location: "Ahmedabad", status: "published", skills: ["Python"] })).body.job;
    sendMail.mockClear();

    const applied = await request(app).post("/api/applications").set(bearer(seeker)).send({ jobId: job._id });
    expect(applied.status).toBe(201);
    await vi.waitFor(() => { expect(sentTo("asha@example.com")).toHaveLength(1); expect(sentTo("rec@example.com")).toHaveLength(1); });
    expect(sentTo("asha@example.com")[0].subject).toBe("Application received: Python Developer");
    expect(sentTo("rec@example.com")[0].subject).toBe("New application for Python Developer");

    sendMail.mockClear();
    const id = applied.body.application._id;
    await request(app).patch(`/api/applications/${id}/status`).set(bearer(rec)).send({ status: "reviewing" });
    await request(app).patch(`/api/applications/${id}/status`).set(bearer(rec)).send({ status: "interview" });
    await vi.waitFor(() => expect(sentTo("asha@example.com")).toHaveLength(1)); // "reviewing" stays in-app only
    expect(sentTo("asha@example.com")[0].subject).toBe("Interview stage: Python Developer");
  });

  it("sends the password reset link", async () => {
    await signup("Asha", "asha@example.com", "job_seeker");
    sendMail.mockClear();
    await request(app).post("/api/auth/forgot-password").send({ email: "asha@example.com" });
    await vi.waitFor(() => expect(sentTo("asha@example.com")).toHaveLength(1));
    expect(sentTo("asha@example.com")[0].text).toMatch(/\/reset-password\/[0-9a-f]{64}/);
  });

  it("escapes user-controlled text in the HTML body and strips line breaks from the subject", async () => {
    await send({ to: "x@example.com", subject: "Hi\r\nBcc: evil@example.com", text: "Hello <script>alert(1)</script> & co" });
    const m = sentTo("x@example.com")[0];
    expect(m.subject).not.toMatch(/[\r\n]/);
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("&lt;script&gt;");
  });

  it("never fails a request when the mail server is down", async () => {
    sendMail.mockRejectedValue(new Error("connection refused"));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await request(app).post("/api/auth/register").send({ name: "Asha", email: "asha@example.com", password: "Pas123!x", role: "job_seeker" });
    expect(res.status).toBe(201);
    await vi.waitFor(() => expect(quiet).toHaveBeenCalled());
    expect(await send({ to: "a@example.com", subject: "s", text: "t" })).toBe(false);
    quiet.mockRestore();
  });

  it("sends nothing for statuses that stay in-app", async () => {
    expect(await sendStatusEmail("a@example.com", "A", "Job", "applied")).toBe(false);
    expect(await sendStatusEmail("a@example.com", "A", "Job", "reviewing")).toBe(false);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("keeps working for an admin token (sanity: unrelated routes untouched)", async () => {
    const a = await User.create({ name: "Admin", email: "admin@example.com", role: "admin", passwordHash: await bcrypt.hash("Pas123!x", 4) });
    expect((await request(app).get("/api/admin/overview").set(bearer(signToken(a)))).status).toBe(200);
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcrypt";
import express from "express";
import mongoose from "mongoose";
import request from "supertest";

const sent = vi.hoisted(() => ({ items: [] as { to: string; url: string; kind: string }[], verificationFails: false }));
vi.mock("../src/services/mailer", () => ({
  sendPasswordResetEmail: async (to: string, url: string) => { sent.items.push({ to, url, kind: "reset" }); },
  sendVerificationEmail: async (to: string, _name: string, token: string) => { sent.items.push({ to, url: `http://localhost:5173/verify-email#token=${token}`, kind: "verification" }); return !sent.verificationFails; },
}));

import { createApp } from "../src/app";
import { connectDB, disconnectDB } from "../src/config/db";
import { authenticate, authorize } from "../src/middleware/auth";
import { errorHandler } from "../src/middleware/errorHandler";
import { PasswordResetToken } from "../src/models/PasswordResetToken";
import { User } from "../src/models/User";
import { signToken } from "../src/utils/jwt";
import { registerVerified } from "./helpers/auth";

const app = createApp();
const creds = { name: "Asha Patel", email: "asha@example.com", password: "Pas123!x" };
const register = (extra: object = {}) => request(app).post("/api/auth/register").send({ ...creds, ...extra });
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

beforeAll(connectDB);
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); });
beforeEach(async () => { await User.deleteMany({}); await PasswordResetToken.deleteMany({}); sent.items.length = 0; sent.verificationFails = false; });

describe("registration", () => {
  it("creates an unverified job seeker, sends verification, and never returns credentials", async () => {
    const res = await register();
    expect(res.status).toBe(201);
    expect(res.body.token).toBeUndefined();
    expect(res.body.user).toBeUndefined();
    expect(res.body.verificationRequired).toBe(true);
    expect(res.body.emailSent).toBe(true);
    const stored = await User.collection.findOne({ email: creds.email }) as { passwordHash: string; emailVerified: boolean; emailVerificationTokenHash: string; emailVerificationExpiresAt: Date } | null;
    expect(stored).toBeTruthy();
    expect(stored!.passwordHash).not.toBe(creds.password);
    expect(stored!.emailVerified).toBe(false);
    expect(stored!.emailVerificationTokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored!.emailVerificationTokenHash).not.toBe(sent.items[0].url.split("token=")[1]);
    expect(sent.items[0].kind).toBe("verification");
    expect(new Date(stored!.emailVerificationExpiresAt).getTime() - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1000);
  });
  it("allows recruiters but refuses to self-register admins", async () => {
    expect((await register({ role: "recruiter", companyName: "Asha Technologies" })).body.verificationRequired).toBe(true);
    expect((await register({ email: "x@example.com", role: "admin" })).status).toBe(400);
  });
  it("rejects duplicate emails (case-insensitive) and weak passwords", async () => {
    await register();
    expect((await register({ email: "ASHA@example.com" })).status).toBe(409);
    expect((await register({ email: "b@example.com", password: "Pass123456" })).status).toBe(400);
    expect((await register({ email: "c@example.com", password: "onlyletters" })).status).toBe(400);
  });
  it("keeps the account unverified when email delivery fails and returns no session", async () => {
    sent.verificationFails = true;
    const res = await register();
    expect(res.status).toBe(201);
    expect(res.body.token).toBeUndefined();
    expect(res.body.emailSent).toBe(false);
    expect((await User.findOne({ email: creds.email }))!.emailVerified).toBe(false);
  });
  it("verifies once and reports invalid, expired, and reused tokens", async () => {
    await register();
    const token = sent.items[0].url.split("#token=")[1];
    expect((await request(app).post("/api/auth/verify-email").send({ token })).status).toBe(200);
    expect((await User.findOne({ email: creds.email }))!.emailVerified).toBe(true);
    expect((await request(app).post("/api/auth/verify-email").send({ token })).body.details.code).toBe("EMAIL_ALREADY_VERIFIED");
    expect((await request(app).post("/api/auth/verify-email").send({ token: "x".repeat(43) })).body.details.code).toBe("EMAIL_VERIFICATION_INVALID");
    await User.deleteMany({}); sent.items.length = 0;
    await register();
    const expired = sent.items[0].url.split("#token=")[1];
    await User.updateOne({ email: creds.email }, { $set: { emailVerificationExpiresAt: new Date(Date.now() - 1000) } });
    expect((await request(app).post("/api/auth/verify-email").send({ token: expired })).body.details.code).toBe("EMAIL_VERIFICATION_EXPIRED");
  });
  it("consumes a verification token only once during concurrent requests", async () => {
    await register();
    const token = sent.items[0].url.split("#token=")[1];
    const results = await Promise.all([
      request(app).post("/api/auth/verify-email").send({ token }),
      request(app).post("/api/auth/verify-email").send({ token }),
    ]);
    expect(results.map((response) => response.status).sort()).toEqual([200, 409]);
    expect((await User.findOne({ email: creds.email }))!.emailVerified).toBe(true);
  });
  it("rotates resend tokens, rejects the old token, and enforces the account cooldown", async () => {
    await register();
    const oldToken = sent.items[0].url.split("#token=")[1];
    await User.updateOne({ email: creds.email }, { $set: { verificationEmailSentAt: new Date(Date.now() - 61_000) } });
    const first = await request(app).post("/api/auth/resend-verification").send({ email: creds.email });
    expect(first.status).toBe(200);
    const newToken = sent.items[1].url.split("#token=")[1];
    expect(newToken).not.toBe(oldToken);
    expect((await request(app).post("/api/auth/verify-email").send({ token: oldToken })).body.details.code).toBe("EMAIL_VERIFICATION_INVALID");
    await request(app).post("/api/auth/resend-verification").send({ email: creds.email });
    expect(sent.items).toHaveLength(2);
    expect((await request(app).post("/api/auth/verify-email").send({ token: newToken })).status).toBe(200);
  });
});

describe("login and sessions", () => {
  beforeEach(async () => { await register(); await User.updateOne({ email: creds.email }, { $set: { emailVerified: true }, $unset: { emailVerificationTokenHash: "", emailVerificationExpiresAt: "" } }); });
  it("logs in with correct credentials", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: creds.email, password: creds.password });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
  });
  it("gives the same error for a wrong password and an unknown email", async () => {
    const a = await request(app).post("/api/auth/login").send({ email: creds.email, password: "Wrong123" });
    const b = await request(app).post("/api/auth/login").send({ email: "nobody@example.com", password: "Wrong123" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.message).toBe(b.body.message);
  });
  it("protects /auth/me", async () => {
    const { body } = await request(app).post("/api/auth/login").send({ email: creds.email, password: creds.password });
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    expect((await request(app).get("/api/auth/me").set(bearer("garbage"))).status).toBe(401);
    const ok = await request(app).get("/api/auth/me").set(bearer(body.token));
    expect(ok.status).toBe(200);
    expect(ok.body.user.email).toBe(creds.email);
  });
  it("blocks suspended users from logging in and from using existing tokens", async () => {
    const { body } = await request(app).post("/api/auth/login").send({ email: creds.email, password: creds.password });
    await User.updateOne({ email: creds.email }, { isBlocked: true });
    expect((await request(app).post("/api/auth/login").send({ email: creds.email, password: creds.password })).status).toBe(403);
    expect((await request(app).get("/api/auth/me").set(bearer(body.token))).status).toBe(403);
  });
  it("rejects unverified login without a JWT and allows a generic resend request", async () => {
    await User.updateOne({ email: creds.email }, { $set: { emailVerified: false } });
    const res = await request(app).post("/api/auth/login").send({ email: creds.email, password: creds.password });
    expect(res.status).toBe(403);
    expect(res.body.details.code).toBe("EMAIL_NOT_VERIFIED");
    expect(res.body.token).toBeUndefined();
    expect((await request(app).post("/api/auth/resend-verification").send({ email: creds.email })).status).toBe(200);
  });
});

describe("role authorization", () => {
  const mini = express();
  mini.get("/admin-only", authenticate, authorize("admin"), (_q, r) => { r.json({ ok: true }); });
  mini.use(errorHandler);

  it("allows only the listed roles", async () => {
    const seeker = await registerVerified(app, creds);
    const admin = await User.create({ name: "Admin", email: "admin@example.com", role: "admin", emailVerified: true, passwordHash: await bcrypt.hash("Pas123!x", 4) });
    expect((await request(mini).get("/admin-only")).status).toBe(401);
    expect((await request(mini).get("/admin-only").set(bearer(seeker))).status).toBe(403);
    expect((await request(mini).get("/admin-only").set(bearer(signToken(admin)))).status).toBe(200);
  });
});

describe("password reset", () => {
  it("does not reveal whether an email exists", async () => {
    const res = await request(app).post("/api/auth/forgot-password").send({ email: "ghost@example.com" });
    expect(res.status).toBe(200);
    expect(sent.items).toHaveLength(0);
  });
  it("resets once, invalidates old sessions, and rejects token reuse", async () => {
    const oldToken = await registerVerified(app, creds);
    await request(app).post("/api/auth/forgot-password").send({ email: creds.email });
    const token = sent.items.find((item) => item.kind === "reset")!.url.split("/reset-password/")[1];

    expect((await request(app).post("/api/auth/reset-password").send({ token, password: "NewP1!as" })).status).toBe(200);
    expect((await request(app).post("/api/auth/reset-password").send({ token, password: "Another1Pass" })).status).toBe(400);
    expect((await request(app).get("/api/auth/me").set(bearer(oldToken))).status).toBe(401);
    expect((await request(app).post("/api/auth/login").send({ email: creds.email, password: creds.password })).status).toBe(401);
    expect((await request(app).post("/api/auth/login").send({ email: creds.email, password: "NewP1!as" })).status).toBe(200);
  });
  it("rejects a bogus token", async () => {
    const res = await request(app).post("/api/auth/reset-password").send({ token: "a".repeat(64), password: "NewP1!as" });
    expect(res.status).toBe(400);
  });
});

describe("change password", () => {
  it("requires the current password and returns a fresh token", async () => {
    const token = await registerVerified(app, creds);
    const bad = await request(app).put("/api/auth/change-password").set(bearer(token)).send({ currentPassword: "Wrong123", newPassword: "NewP1!as" });
    expect(bad.status).toBe(400);
    const ok = await request(app).put("/api/auth/change-password").set(bearer(token)).send({ currentPassword: creds.password, newPassword: "NewP1!as" });
    expect(ok.status).toBe(200);
    expect((await request(app).get("/api/auth/me").set(bearer(token))).status).toBe(401);
    expect((await request(app).get("/api/auth/me").set(bearer(ok.body.token))).status).toBe(200);
  });
});

describe("profile", () => {
  it("updates allowed fields, dedupes skills, and ignores role/email changes", async () => {
    const token = await registerVerified(app, creds);
    const res = await request(app).put("/api/users/me").set(bearer(token)).send({
      headline: "Aspiring backend developer",
      skills: ["Python", "python", "MongoDB"],
      education: [{ institution: "Gujarat University", degree: "BCA", endYear: 2026 }],
      experience: [{ company: "Acme", title: "Intern", startDate: "2025-06", endDate: "2025-08" }],
      preferences: { jobTypes: ["internship"], locations: ["Ahmedabad"] },
      role: "admin",
      email: "hacker@example.com",
    });
    expect(res.status).toBe(200);
    expect(res.body.user.skills).toEqual(["Python", "MongoDB"]);
    expect(res.body.user.role).toBe("job_seeker");
    expect(res.body.user.email).toBe(creds.email);
    expect(res.body.user.preferences.jobTypes).toEqual(["internship"]);
  });
  it("rejects invalid data and unauthenticated requests", async () => {
    const token = await registerVerified(app, creds);
    expect((await request(app).put("/api/users/me").send({ headline: "x" })).status).toBe(401);
    const bad = await request(app).put("/api/users/me").set(bearer(token)).send({ experience: [{ company: "A", title: "B", startDate: "June 2025" }] });
    expect(bad.status).toBe(400);
  });
});

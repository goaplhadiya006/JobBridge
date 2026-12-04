import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app";
import { env } from "../src/config/env";
import { connectDB, disconnectDB } from "../src/config/db";
import { User } from "../src/models/User";
import { registerVerified } from "./helpers/auth";

const app = createApp();
const creds = { name: "Asha Patel", email: "asha@example.com", password: "Pas123!x" };

beforeAll(connectDB);
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); });
beforeEach(async () => { await User.deleteMany({}); });

describe("HTTP hardening", () => {
  it("sets security headers and hides the framework", async () => {
    const res = await request(app).get("/api/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBeDefined();
    expect(res.headers["strict-transport-security"]).toBeDefined();
  });

  it("marks personal and admin responses as non-cacheable", async () => {
    const token = await registerVerified(app, creds);
    const me = await request(app).get("/api/auth/me").set({ Authorization: `Bearer ${token}` });
    expect(me.headers["cache-control"]).toBe("no-store");
    expect((await request(app).get("/api/admin/overview")).headers["cache-control"]).toBe("no-store");
  });

  it("only allows the configured browser origin (CORS)", async () => {
    const ok = await request(app).get("/api/health").set("Origin", "http://localhost:5173");
    expect(ok.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    const bad = await request(app).get("/api/health").set("Origin", "https://evil.example");
    expect(bad.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("allows the configured LAN frontend origin for phone testing", async () => {
    const original = env.CLIENT_URL;
    env.CLIENT_URL = "http://192.0.2.10:5173,http://localhost:5173";
    try {
      const lanApp = createApp();
      const res = await request(lanApp).get("/api/health").set("Origin", "http://192.0.2.10:5173");
      expect(res.headers["access-control-allow-origin"]).toBe("http://192.0.2.10:5173");
    } finally {
      env.CLIENT_URL = original;
    }
  });

  it("answers unknown routes and oversized bodies with JSON errors, not stack traces", async () => {
    const nf = await request(app).get("/api/nope");
    expect(nf.status).toBe(404);
    expect(nf.body.success).toBe(false);
    const big = await request(app).post("/api/auth/login").send({ email: "a@example.com", password: "x".repeat(2 * 1024 * 1024) });
    expect(big.status).toBe(413);
    expect(JSON.stringify(big.body)).not.toMatch(/node_modules|at \w+ \(/);
    const broken = await request(app).post("/api/auth/login").set("Content-Type", "application/json").send("{not json");
    expect(broken.status).toBe(400);
  });
});

describe("input attacks", () => {
  it("rejects NoSQL operator objects in login fields", async () => {
    await request(app).post("/api/auth/register").send(creds);
    const res = await request(app).post("/api/auth/login").send({ email: { $gt: "" }, password: { $gt: "" } });
    expect(res.status).toBe(400);
  });

  it("strips $ operators from query strings instead of executing them", async () => {
    const res = await request(app).get("/api/jobs").query({ "category[$ne]": "x", "q[$regex]": ".*" });
    expect(res.status).toBeLessThan(500);
  });

  it("refuses to register with a role of admin or extra privileged fields", async () => {
    expect((await request(app).post("/api/auth/register").send({ ...creds, role: "admin" })).status).toBe(400);
    const ok = await request(app).post("/api/auth/register").send({ ...creds, isBlocked: false, tokenVersion: 99, role: "job_seeker" });
    expect(ok.status).toBe(201);
    expect((await User.findOne({ email: creds.email }).select("+tokenVersion"))!.tokenVersion).toBe(0);
  });

  it("rejects tokens that are tampered with, unsigned or signed with another secret", async () => {
    const token = await registerVerified(app, creds);
    const [h, p, s] = token.split(".");
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url")}.${p}.`;
    for (const bad of [`${h}.${p}.${s.slice(0, -2)}xx`, none, "garbage"]) {
      expect((await request(app).get("/api/auth/me").set({ Authorization: `Bearer ${bad}` })).status).toBe(401);
    }
  });

  it("does not let one user read another user's resume or application", async () => {
    const a = await registerVerified(app, creds);
    const b = await registerVerified(app, { ...creds, email: "b@example.com" });
    expect((await request(app).get("/api/resumes/507f1f77bcf86cd799439011/file").set({ Authorization: `Bearer ${a}` })).status).toBe(404);
    expect((await request(app).get("/api/applications/507f1f77bcf86cd799439011").set({ Authorization: `Bearer ${b}` })).status).toBe(404);
  });
});

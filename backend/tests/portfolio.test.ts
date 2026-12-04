import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app";
import { connectDB, disconnectDB } from "../src/config/db";
import { Portfolio } from "../src/models/Portfolio";
import { User } from "../src/models/User";
import { signToken } from "../src/utils/jwt";

const app = createApp();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
let owner: string; let other: string; let recruiter: string;

beforeAll(async () => { await connectDB(); await Portfolio.init(); });
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); });
beforeEach(async () => {
  await Promise.all([Portfolio, User].map((model) => model.deleteMany({})));
  const [ownerUser, otherUser, recruiterUser] = await Promise.all([
    User.create({ name: "Portfolio Owner", email: "owner@example.test", passwordHash: await bcrypt.hash("pass", 4), role: "job_seeker", phone: "+15551234567", headline: "Frontend developer", skills: ["React", "TypeScript"] }),
    User.create({ name: "Another Candidate", email: "other@example.test", passwordHash: await bcrypt.hash("pass", 4), role: "job_seeker" }),
    User.create({ name: "Recruiter", email: "recruiter@example.test", passwordHash: await bcrypt.hash("pass", 4), role: "recruiter" }),
  ]);
  owner = signToken(ownerUser); other = signToken(otherUser); recruiter = signToken(recruiterUser);
});

const publicPortfolio = {
  slug: "portfolio-owner", isPublic: true, introduction: "A short professional introduction.",
  projects: [{ id: "project-1", title: "Open source dashboard", description: "Built a responsive dashboard.", role: "Frontend developer", technologies: ["React", "TypeScript"], repositoryUrl: "https://github.com/example/dashboard", liveDemoUrl: "https://demo.example.org", screenshots: ["https://cdn.example.org/dashboard.png"] }],
  certifications: [{ id: "cert-1", title: "Example certification", issuer: "Example Institute", date: "2025", description: "Earned certificate" }],
  achievements: [{ id: "award-1", title: "Hackathon finalist", issuer: "Example Hackathon", date: "2024", description: "Finalist" }],
};

describe("digital portfolio privacy and ownership", () => {
  it("keeps a private portfolio hidden and exposes only selected public profile fields", async () => {
    const privateCopy = { ...publicPortfolio, isPublic: false, slug: "private-owner" };
    expect((await request(app).put("/api/portfolios/me").set(auth(owner)).send(privateCopy)).status).toBe(200);
    expect((await request(app).get("/api/portfolios/private-owner")).status).toBe(404);
    expect((await request(app).get("/api/portfolios/me").set(auth(recruiter))).status).toBe(403);

    expect((await request(app).put("/api/portfolios/me").set(auth(owner)).send(publicPortfolio)).status).toBe(200);
    const response = await request(app).get("/api/portfolios/portfolio-owner");
    expect(response.status).toBe(200);
    expect(response.body.candidate).toMatchObject({ name: "Portfolio Owner", headline: "Frontend developer", skills: ["React", "TypeScript"] });
    expect(JSON.stringify(response.body)).not.toContain("owner@example.test");
    expect(JSON.stringify(response.body)).not.toContain("+15551234567");
    expect(response.body.portfolio).not.toHaveProperty("user");
  });

  it("prevents duplicate slugs and prevents users from editing another user's portfolio", async () => {
    expect((await request(app).put("/api/portfolios/me").set(auth(owner)).send(publicPortfolio)).status).toBe(200);
    const collision = await request(app).put("/api/portfolios/me").set(auth(other)).send({ ...publicPortfolio, introduction: "My portfolio" });
    expect(collision.status).toBe(409);
    expect((await request(app).get("/api/portfolios/me").set(auth(other))).body.portfolio).toBeNull();
  });

  it("rejects unsafe links and malformed slugs", async () => {
    const unsafe = { ...publicPortfolio, projects: [{ ...publicPortfolio.projects[0], liveDemoUrl: "http://localhost:5173" }] };
    expect((await request(app).put("/api/portfolios/me").set(auth(owner)).send(unsafe)).status).toBe(400);
    expect((await request(app).get("/api/portfolios/%3Cscript%3E")).status).toBe(404);
    expect((await request(app).put("/api/portfolios/me").set(auth(owner)).send({ ...publicPortfolio, slug: "../../private" })).status).toBe(400);
  });
});

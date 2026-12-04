import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app";
import { registerVerified } from "./helpers/auth";
import { connectDB, disconnectDB } from "../src/config/db";
import { Company } from "../src/models/Company";
import { Job } from "../src/models/Job";
import { User } from "../src/models/User";

const app = createApp();
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const signup = async (email: string, role: "job_seeker" | "recruiter") =>
  registerVerified(app, { name: "Test User", email, password: "Pas123!x", role });

const jobBody = (over: object = {}) => ({
  title: "Python Developer",
  description: "Build and maintain backend services using Python, Flask and MongoDB for our product.",
  skills: ["Python", "python", "MongoDB"],
  category: "Python Developer",
  type: "full_time",
  location: "Ahmedabad",
  status: "published",
  ...over,
});

let rec: string, rec2: string, seeker: string;

beforeAll(connectDB);
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); });
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Company.deleteMany({}), Job.deleteMany({})]);
  rec = await signup("rec@example.com", "recruiter");
  rec2 = await signup("rec2@example.com", "recruiter");
  seeker = await signup("seeker@example.com", "job_seeker");
});

const makeCompany = (token: string, name = "Acme Tech") => request(app).post("/api/companies").set(bearer(token)).send({ name, location: "Ahmedabad" });

describe("companies", () => {
  it("lets a recruiter create one company with a unique slug; seekers cannot", async () => {
    expect((await makeCompany(seeker)).status).toBe(403);
    const a = await makeCompany(rec);
    expect(a.status).toBe(201);
    expect(a.body.company.slug).toBe("acme-tech");
    expect((await makeCompany(rec)).status).toBe(409); // second company for same recruiter
    expect((await makeCompany(rec2)).body.company.slug).toBe("acme-tech-2"); // same name, different slug
  });
  it("serves public list and detail pages and edits own company", async () => {
    await makeCompany(rec);
    const liveJob = (await request(app).post("/api/jobs").set(bearer(rec)).send(jobBody())).body.job;
    const expiredJob = (await request(app).post("/api/jobs").set(bearer(rec)).send(jobBody({ title: "Expired Developer" }))).body.job;
    await Job.collection.updateOne({ _id: new mongoose.Types.ObjectId(expiredJob._id) }, { $set: { deadline: new Date(Date.now() - 60_000) } });
    const list = await request(app).get("/api/companies");
    expect(list.body.companies).toHaveLength(1);
    expect(list.body.companies[0].openJobs).toBe(1);
    const profile = await request(app).get("/api/companies/acme-tech");
    expect(profile.status).toBe(200);
    expect(profile.body.jobs.map((job: { _id: string }) => job._id)).toEqual([liveJob._id]);
    expect((await request(app).get("/api/companies/nope")).status).toBe(404);
    const upd = await request(app).put("/api/companies/mine").set(bearer(rec)).send({ industry: "Software" });
    expect(upd.body.company.industry).toBe("Software");
    expect(upd.body.company.slug).toBe("acme-tech");
  });
});

describe("job creation and authorization", () => {
  it("requires a company, validates input, and dedupes skills", async () => {
    expect((await request(app).post("/api/jobs").set(bearer(rec)).send(jobBody())).status).toBe(400); // no company yet
    await makeCompany(rec);
    expect((await request(app).post("/api/jobs").set(bearer(rec)).send(jobBody({ title: "x" }))).status).toBe(400);
    expect((await request(app).post("/api/jobs").set(bearer(rec)).send(jobBody({ salary: { min: 10, max: 5 } }))).status).toBe(400);
    const ok = await request(app).post("/api/jobs").set(bearer(rec)).send(jobBody());
    expect(ok.status).toBe(201);
    expect(ok.body.job.skills).toEqual(["Python", "MongoDB"]);
    expect(ok.body.job.publishedAt).toBeTruthy();
  });
  it("rejects anonymous users and job seekers", async () => {
    expect((await request(app).post("/api/jobs").send(jobBody())).status).toBe(401);
    expect((await request(app).post("/api/jobs").set(bearer(seeker)).send(jobBody())).status).toBe(403);
  });
  it("only lets the owner edit, close or delete a job", async () => {
    await makeCompany(rec); await makeCompany(rec2, "Other Co");
    const id = (await request(app).post("/api/jobs").set(bearer(rec)).send(jobBody())).body.job._id;
    expect((await request(app).put(`/api/jobs/${id}`).set(bearer(rec2)).send({ title: "Hijacked" })).status).toBe(403);
    expect((await request(app).delete(`/api/jobs/${id}`).set(bearer(rec2))).status).toBe(403);
    expect((await request(app).put(`/api/jobs/${id}`).set(bearer(rec)).send({ title: "Senior Python Developer" })).body.job.title).toBe("Senior Python Developer");
    expect((await request(app).patch(`/api/jobs/${id}/status`).set(bearer(rec)).send({ status: "closed" })).body.job.status).toBe("closed");
    expect((await request(app).delete(`/api/jobs/${id}`).set(bearer(rec))).status).toBe(200);
    expect((await request(app).get(`/api/jobs/${id}`)).status).toBe(404);
  });
});

describe("job search and visibility", () => {
  beforeEach(async () => {
    await makeCompany(rec);
    const post = (o: object) => request(app).post("/api/jobs").set(bearer(rec)).send(jobBody(o));
    await post({});
    await post({ title: "React Developer", skills: ["React", "TypeScript"], category: "Web Developer", location: "Mumbai" });
    await post({ title: "Data Intern", type: "internship", skills: ["Pandas"], category: "Data Analyst" });
    await post({ title: "Hidden Draft", status: "draft" });
  });
  it("lists only published jobs, and keeps internships on their own endpoint", async () => {
    const jobs = await request(app).get("/api/jobs");
    expect(jobs.body.jobs.map((j: { title: string }) => j.title).sort()).toEqual(["Python Developer", "React Developer"]);
    const interns = await request(app).get("/api/internships");
    expect(interns.body.jobs).toHaveLength(1);
    expect(interns.body.jobs[0].title).toBe("Data Intern");
  });
  it("filters by keyword, location, skills and paginates", async () => {
    expect((await request(app).get("/api/jobs?q=react")).body.pagination.total).toBe(1);
    expect((await request(app).get("/api/jobs?location=mumbai")).body.jobs[0].title).toBe("React Developer");
    expect((await request(app).get("/api/jobs?skills=Python,MongoDB")).body.jobs).toHaveLength(1);
    expect((await request(app).get("/api/jobs?limit=1&page=2")).body.jobs).toHaveLength(1);
    expect((await request(app).get("/api/jobs?type=bogus")).status).toBe(400);
  });
  it("treats regex characters in the search as plain text", async () => {
    const res = await request(app).get("/api/jobs?q=.*");
    expect(res.status).toBe(200);
    expect(res.body.jobs).toHaveLength(0);
  });
  it("hides drafts, blocked jobs and expired jobs from the public but not from the owner", async () => {
    const draft = (await Job.findOne({ title: "Hidden Draft" }))!;
    expect((await request(app).get(`/api/jobs/${draft.id}`)).status).toBe(404);
    expect((await request(app).get(`/api/jobs/${draft.id}`).set(bearer(rec))).status).toBe(200);
    expect((await request(app).get(`/api/jobs/${draft.id}`).set(bearer(rec2))).status).toBe(404);
    await Job.updateOne({ title: "React Developer" }, { isBlocked: true });
    await Job.updateOne({ title: "Python Developer" }, { deadline: new Date(Date.now() - 86400000) });
    expect((await request(app).get("/api/jobs")).body.jobs).toHaveLength(0);
    expect((await request(app).get("/api/jobs/mine").set(bearer(rec))).body.jobs).toHaveLength(4);
  });
  it("returns 404 for malformed ids instead of crashing", async () => {
    expect((await request(app).get("/api/jobs/not-an-id")).status).toBe(404);
  });
});

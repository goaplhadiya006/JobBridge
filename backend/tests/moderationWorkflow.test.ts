import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app";
import { connectDB, disconnectDB } from "../src/config/db";
import { ActivityLog } from "../src/models/ActivityLog";
import { Company } from "../src/models/Company";
import { CompanyVerification } from "../src/models/CompanyVerification";
import { Job } from "../src/models/Job";
import { ModerationReport } from "../src/models/ModerationReport";
import { User } from "../src/models/User";
import { deleteFile } from "../src/services/fileStorage";
import { signToken } from "../src/utils/jwt";
import { registerVerified } from "./helpers/auth";

const app = createApp();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const pdf = Buffer.from("%PDF-1.4\nprivate verification record\n%%EOF");
let admin: string; let recruiter: string; let anotherRecruiter: string; let candidate: string; let companyId: string; let slug: string; let jobId: string;

beforeAll(async () => { await connectDB(); await Promise.all([CompanyVerification.init(), ModerationReport.init()]); });
afterAll(async () => {
  const docs = await CompanyVerification.find().select("+documentKey").lean();
  await Promise.all(docs.map((item) => deleteFile(item.documentKey)));
  await mongoose.connection.dropDatabase();
  await disconnectDB();
});
beforeEach(async () => {
  const existingDocuments = await CompanyVerification.find().select("+documentKey").lean();
  await Promise.all(existingDocuments.map((item) => deleteFile(item.documentKey)));
  await Promise.all([User, Company, Job, CompanyVerification, ModerationReport, ActivityLog].map((model) => model.deleteMany({})));
  const adminUser = await User.create({ name: "Moderator", email: "moderator@example.com", role: "admin", passwordHash: await bcrypt.hash("Pas123!x", 4) });
  admin = signToken(adminUser);
  recruiter = await registerVerified(app, { name: "Recruiter", email: "recruiter@example.com", role: "recruiter" });
  anotherRecruiter = await registerVerified(app, { name: "Other Recruiter", email: "other-recruiter@example.com", role: "recruiter" });
  candidate = await registerVerified(app, { name: "Candidate", email: "candidate@example.com", role: "job_seeker" });
  const made = await request(app).post("/api/companies").set(auth(recruiter)).send({ name: "Safe Systems", website: "https://safe.example" });
  companyId = made.body.company._id; slug = made.body.company.slug;
  const created = await request(app).post("/api/jobs").set(auth(recruiter)).send({ title: "Backend Engineer", description: "Build reliable services for our product using Node and MongoDB.", type: "full_time", location: "Ahmedabad", status: "published", skills: ["Node"] });
  jobId = created.body.job._id;
});

describe("company verification and suspicious reporting", () => {
  it("restricts requests and documents, keeps documents private, and publishes a badge only on admin approval", async () => {
    expect((await request(app).post("/api/company-verification/mine")).status).toBe(401);
    expect((await request(app).get("/api/admin/moderation/verifications").set(auth(candidate))).status).toBe(403);
    expect((await request(app).post("/api/company-verification/mine").set(auth(candidate))).status).toBe(403);
    const submitted = await request(app).post("/api/company-verification/mine").set(auth(recruiter)).field("note", "Business registration attached").attach("document", pdf, { filename: "registration.pdf", contentType: "application/pdf" });
    expect(submitted.status).toBe(201);
    expect(submitted.body.request).toMatchObject({ status: "pending", documentName: "registration.pdf" });
    expect(JSON.stringify(submitted.body)).not.toContain("documentKey");
    const publicBefore = await request(app).get(`/api/companies/${slug}`);
    expect(publicBefore.body.company.isVerified).toBe(false);
    expect(JSON.stringify(publicBefore.body)).not.toContain("registration.pdf");
    expect((await request(app).get("/api/company-verification/mine").set(auth(anotherRecruiter))).status).toBe(404);
    expect((await request(app).get("/api/admin/moderation/verifications").set(auth(recruiter))).status).toBe(403);

    const id = submitted.body.request._id;
    const queue = await request(app).get("/api/admin/moderation/verifications?status=pending").set(auth(admin));
    expect(queue.status).toBe(200); expect(queue.body.requests).toHaveLength(1);
    expect(JSON.stringify(queue.body)).not.toContain("documentKey");
    expect((await request(app).get(`/api/admin/moderation/verifications/${id}/document`).set(auth(candidate))).status).toBe(403);
    const document = await request(app).get(`/api/admin/moderation/verifications/${id}/document`).set(auth(admin));
    expect(document.status).toBe(200); expect(document.headers["content-type"]).toContain("application/pdf"); expect(document.body).toEqual(pdf);
    expect((await request(app).patch(`/api/admin/moderation/verifications/${id}`).set(auth(recruiter)).send({ status: "approved" })).status).toBe(403);
    const approved = await request(app).patch(`/api/admin/moderation/verifications/${id}`).set(auth(admin)).send({ status: "approved", note: "Registration details reviewed" });
    expect(approved.status).toBe(200); expect(approved.body.company.isVerified).toBe(true); expect(approved.body.request.history).toHaveLength(2);
    const publicAfter = await request(app).get(`/api/companies/${slug}`);
    expect(publicAfter.body.company.isVerified).toBe(true);
    expect(JSON.stringify(publicAfter.body)).not.toContain("Registration details reviewed");
    expect((await CompanyVerification.findById(id).select("+documentKey")).documentKey).toContain("company-verification");
    expect(await ActivityLog.countDocuments({ action: "company_verification_decided" })).toBe(1);
  });

  it("rate-limits repeated reports, closes review with audit history, and blocks only after admin action", async () => {
    expect((await request(app).post("/api/reports").send({ targetType: "job", targetId: jobId, reason: "duplicate" })).status).toBe(401);
    const input = { targetType: "job", targetId: jobId, reason: "misleading_listing", details: "This listing appears to be copied." };
    const [first, duplicate] = await Promise.all([
      request(app).post("/api/reports").set(auth(candidate)).send(input),
      request(app).post("/api/reports").set(auth(candidate)).send(input),
    ]);
    expect([first.status, duplicate.status].sort()).toEqual([201, 409]);
    const report = first.status === 201 ? first.body.report : duplicate.body.report;
    expect((await request(app).post("/api/reports").set(auth(recruiter)).send(input)).status).toBe(403);
    const companyReport = await request(app).post("/api/reports").set(auth(candidate)).send({ targetType: "company", targetId: companyId, reason: "fake_company" });
    expect(companyReport.status).toBe(201);
    const queue = await request(app).get("/api/admin/moderation/reports?status=pending&targetType=job").set(auth(admin));
    expect(queue.status).toBe(200); expect(queue.body.reports).toHaveLength(1); expect(queue.body.reports[0].reviewSignals).toEqual([]);
    const fullQueue = await request(app).get("/api/admin/moderation/reports?status=pending").set(auth(admin));
    expect(fullQueue.body.reports).toHaveLength(2);
    expect(fullQueue.body.reports.find((row: { targetType: string }) => row.targetType === "job").target).not.toHaveProperty("postedBy");
    expect(fullQueue.body.reports.find((row: { targetType: string }) => row.targetType === "company").target).not.toHaveProperty("owner");
    const id = report._id;
    expect((await request(app).patch(`/api/admin/moderation/reports/${id}`).set(auth(candidate)).send({ status: "in_review" })).status).toBe(403);
    expect((await request(app).patch(`/api/admin/moderation/reports/${id}`).set(auth(admin)).send({ status: "in_review", note: "Checking the employer details" })).status).toBe(200);
    expect((await request(app).get(`/api/jobs/${jobId}`)).status).toBe(200);
    expect((await request(app).patch(`/api/admin/moderation/reports/${id}`).set(auth(admin)).send({ status: "actioned", note: "Listing violated policy" })).status).toBe(200);
    expect((await request(app).get(`/api/jobs/${jobId}`)).status).toBe(404);
    const saved = await ModerationReport.findById(id).lean();
    expect(saved?.history.map((entry) => entry.status)).toEqual(["pending", "in_review", "actioned"]);
    expect(await ActivityLog.countDocuments({ action: "moderation_report_reviewed" })).toBe(2);
  });
});

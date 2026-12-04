import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app";
import { connectDB, disconnectDB } from "../src/config/db";
import { Company } from "../src/models/Company";
import { Job } from "../src/models/Job";
import { JobAlert } from "../src/models/JobAlert";
import { JobAlertDelivery } from "../src/models/JobAlertDelivery";
import { Notification } from "../src/models/Notification";
import { User } from "../src/models/User";
import { dispatchJobAlerts, isValidJobAlertUnsubscribeToken, jobAlertUnsubscribeToken, matchesJobAlert, nextDigestDate, retryDelayMinutes } from "../src/services/jobAlerts";
import { registerVerified } from "./helpers/auth";

const app = createApp();
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const createUser = (email: string, role: "job_seeker" | "recruiter" = "job_seeker") => registerVerified(app, { name: email.split("@")[0], email, password: "Pas123!x", role });
const tomorrow = (date = new Date()) => new Date(date.getTime() + 24 * 60 * 60 * 1000);

let candidate: string, candidateId: string, other: string, recruiter: string, companyId: string;
let recruiterId: string;

beforeAll(async () => {
  await connectDB();
  await Promise.all([JobAlert.init(), JobAlertDelivery.init(), Notification.init()]);
});
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); });
beforeEach(async () => {
  await Promise.all([User, Company, Job, JobAlert, JobAlertDelivery, Notification].map((model) => model.deleteMany({})));
  [candidate, other, recruiter] = await Promise.all([createUser("alerts-candidate@example.com"), createUser("alerts-other@example.com"), createUser("alerts-recruiter@example.com", "recruiter")]);
  candidateId = (await User.findOne({ email: "alerts-candidate@example.com" }).select("_id").lean())!._id.toString();
  const company = await request(app).post("/api/companies").set(bearer(recruiter)).send({ name: "Alert Test Company" });
  companyId = company.body.company._id;
  recruiterId = company.body.company.owner;
});

describe("smart job alert matching and scheduling", () => {
  it("matches only explicit filters, keeps salary currencies/periods comparable, and schedules bounded retries", () => {
    const filter = { title: "developer", skills: ["React"], location: "remote", workplaceType: "hybrid" as const, experienceLevel: "mid" as const, employmentType: "full_time" as const, salary: { min: 100, currency: "INR", period: "month" as const } };
    const job = { _id: new mongoose.Types.ObjectId(), title: "Frontend Developer", skills: ["react"], location: "Remote eligible", workplaceType: "hybrid", isRemote: false, experienceLevel: "mid", type: "full_time", salary: { min: 120, max: 200, currency: "INR", period: "month" } };
    expect(matchesJobAlert(filter, job)).toBe(true);
    expect(matchesJobAlert(filter, { ...job, workplaceType: "onsite" })).toBe(false);
    expect(matchesJobAlert(filter, { ...job, salary: { ...job.salary!, currency: "USD" } })).toBe(false);
    expect(nextDigestDate(new Date("2026-01-01T00:00:00Z"), "daily").toISOString()).toBe("2026-01-02T00:00:00.000Z");
    expect(nextDigestDate(new Date("2026-01-01T00:00:00Z"), "weekly").toISOString()).toBe("2026-01-08T00:00:00.000Z");
    expect([1, 2, 3, 4, 5, 6].map(retryDelayMinutes)).toEqual([1, 5, 15, 60, 240, 240]);
  });

  it("creates owned alerts, detects new matching jobs, and deduplicates parallel dispatches", async () => {
    const created = await request(app).post("/api/job-alerts").set(bearer(candidate)).send({ title: "Engineer", skills: ["Node.js"], workplaceType: "hybrid", frequency: "daily", inAppEnabled: true, emailEnabled: false });
    expect(created.status).toBe(201);
    const alertId = created.body.alert._id as string;
    expect(created.body.alert.user).toBeUndefined();
    const job = await Job.create({ company: companyId, postedBy: recruiterId, title: "Platform Engineer", description: "Build and operate backend services for our product team.", skills: ["Node.js"], category: "Software Developer", type: "full_time", location: "Remote", workplaceType: "hybrid", isRemote: false, experienceLevel: "mid", minExperienceYears: 3, educationLevel: "any", openings: 1, status: "published", publishedAt: new Date(Date.now() + 5) });

    const now = tomorrow(tomorrow());
    await Promise.all([dispatchJobAlerts(now), dispatchJobAlerts(now)]);
    expect(await JobAlertDelivery.countDocuments({ alert: alertId, job: job._id, channel: "in_app", state: "sent" })).toBe(1);
    expect(await Notification.countDocuments({ user: candidateId, type: "job_alert", link: `/jobs/${job._id}` })).toBe(1);
    const otherAlerts = await request(app).get("/api/job-alerts").set(bearer(other));
    expect(otherAlerts.body.alerts).toHaveLength(0);
    expect((await request(app).patch(`/api/job-alerts/${alertId}`).set(bearer(other)).send({ status: "paused" })).status).toBe(404);
    expect((await request(app).delete(`/api/job-alerts/${alertId}`).set(bearer(other))).status).toBe(404);
    expect((await request(app).get("/api/job-alerts").set(bearer(candidate))).body.alerts).toHaveLength(1);
    expect((await request(app).patch(`/api/job-alerts/${alertId}`).set(bearer(candidate)).send({ status: "paused" })).body.alert.status).toBe("paused");
    expect((await request(app).delete(`/api/job-alerts/${alertId}`).set(bearer(candidate))).status).toBe(200);
  });

  it("validates alert filters and protects the email unsubscribe endpoint with a signed token", async () => {
    expect((await request(app).post("/api/job-alerts").set(bearer(candidate)).send({ workplaceType: "any" })).status).toBe(400);
    const created = await request(app).post("/api/job-alerts").set(bearer(candidate)).send({ skills: ["React"], emailEnabled: false });
    const id = created.body.alert._id as string;
    const token = jobAlertUnsubscribeToken(id);
    expect(isValidJobAlertUnsubscribeToken(id, token)).toBe(true);
    const alteredToken = `${token[0] === "0" ? "1" : "0"}${token.slice(1)}`;
    expect(isValidJobAlertUnsubscribeToken(id, alteredToken)).toBe(false);
    expect((await request(app).post(`/api/job-alerts/${id}/unsubscribe`).send({ token })).status).toBe(200);
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app";
import { registerVerified } from "./helpers/auth";
import { connectDB, disconnectDB } from "../src/config/db";
import { Application } from "../src/models/Application";
import { Company } from "../src/models/Company";
import { Job } from "../src/models/Job";
import { Notification } from "../src/models/Notification";
import { SavedJob } from "../src/models/SavedJob";
import { User } from "../src/models/User";
import { dispatchDueApplicationReminders } from "../src/services/applicationReminders";

const app = createApp();
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const signup = async (email: string, role: "job_seeker" | "recruiter") =>
  registerVerified(app, { name: email.split("@")[0], email, password: "Pas123!x", role });

let rec: string, rec2: string, seeker: string, seeker2: string, jobId: string;

beforeAll(async () => { await connectDB(); await Application.init(); }); // init() makes sure the unique index exists before the concurrency test
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); });
beforeEach(async () => {
  await Promise.all([User, Company, Job, Application, SavedJob, Notification].map((m) => m.deleteMany({})));
  [rec, rec2, seeker, seeker2] = [
    await signup("rec@example.com", "recruiter"), await signup("rec2@example.com", "recruiter"),
    await signup("asha@example.com", "job_seeker"), await signup("ravi@example.com", "job_seeker"),
  ];
  await request(app).post("/api/companies").set(bearer(rec)).send({ name: "Acme Tech" });
  jobId = (await request(app).post("/api/jobs").set(bearer(rec)).send({
    title: "Python Developer", description: "Build backend services with Python and MongoDB for our product.",
    type: "full_time", location: "Ahmedabad", skills: ["Python", "MongoDB"], status: "published",
  })).body.job._id;
});

const apply = (token: string, body: object = { jobId }) => request(app).post("/api/applications").set(bearer(token)).send(body);

describe("applying", () => {
  it("creates an application with status 'applied' and notifies both sides", async () => {
    const res = await apply(seeker, { jobId, coverLetter: "I'd love to join." });
    expect(res.status).toBe(201);
    expect(res.body.application.status).toBe("applied");
    expect(res.body.application.matchScore).toBeUndefined(); // this candidate has no skills or resume to score, so no score is invented (see matching.test.ts for scored applications)
    const mine = await request(app).get("/api/notifications").set(bearer(seeker));
    expect(mine.body.notifications[0].type).toBe("application_submitted");
    const theirs = await request(app).get("/api/notifications").set(bearer(rec));
    expect(theirs.body.notifications[0].type).toBe("new_application");
    expect(theirs.body.unreadCount).toBe(1);
  });
  it("prevents duplicate applications, including concurrent ones", async () => {
    expect((await apply(seeker)).status).toBe(201);
    expect((await apply(seeker)).status).toBe(409);
    const [a, b] = await Promise.all([apply(seeker2), apply(seeker2)]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect([a, b].find((res) => res.status === 409)?.body.message).toBe("You have already applied to this job.");
    expect(await Application.countDocuments({ job: jobId })).toBe(2);
  });
  it("only job seekers can apply, and only to live jobs", async () => {
    expect((await request(app).post("/api/applications").send({ jobId })).status).toBe(401);
    expect((await apply(rec)).status).toBe(403);
    expect((await apply(seeker, { jobId: "nope" })).status).toBe(400);
    await Job.updateOne({ _id: jobId }, { status: "closed" });
    expect((await apply(seeker)).status).toBe(404);
    await Job.updateOne({ _id: jobId }, { status: "published", deadline: new Date(Date.now() - 1000) });
    expect((await apply(seeker)).status).toBe(400);
  });
  it("lists a seeker's own applications only", async () => {
    await apply(seeker); await apply(seeker2);
    const res = await request(app).get("/api/applications/mine").set(bearer(seeker));
    expect(res.body.applications).toHaveLength(1);
    expect((await request(app).get("/api/applications/mine").set(bearer(rec))).status).toBe(403);
  });
  it("summarizes only the authenticated candidate's application statuses", async () => {
    const own = (await apply(seeker)).body.application._id;
    await apply(seeker2);
    await Application.updateOne({ _id: own }, { $set: { status: "shortlisted" } });
    const summary = await request(app).get("/api/applications/mine/summary").set(bearer(seeker));
    expect(summary.status).toBe(200);
    expect(summary.body.total).toBe(1);
    expect(summary.body.statuses.shortlisted).toBe(1);
    expect(summary.body.statuses.applied).toBe(0);
    expect(summary.body.recentApplications).toHaveLength(1);
    expect(summary.body.recentApplications[0].job.title).toBe("Python Developer");
    expect((await request(app).get("/api/applications/mine/summary").set(bearer(rec))).status).toBe(403);
  });
  it("searches and filters the candidate's own applications", async () => {
    await apply(seeker); await apply(seeker2);
    const found = await request(app).get("/api/applications/mine?q=Python").set(bearer(seeker));
    expect(found.body.applications).toHaveLength(1);
    expect((await request(app).get("/api/applications/mine?status=reviewing").set(bearer(seeker))).body.applications).toHaveLength(0);
  });
  it("tells the job page whether the viewer already applied or saved", async () => {
    await apply(seeker);
    expect((await request(app).get(`/api/jobs/${jobId}`).set(bearer(seeker))).body.viewer).toEqual({ applied: true, saved: false });
    expect((await request(app).get(`/api/jobs/${jobId}`).set(bearer(seeker2))).body.viewer).toEqual({ applied: false, saved: false });
    expect((await request(app).get(`/api/jobs/${jobId}`)).body.viewer).toBeUndefined();
  });
});

describe("recruiter review", () => {
  let appId: string;
  beforeEach(async () => { appId = (await apply(seeker)).body.application._id; });

  it("shows applications only to the recruiter who owns the job", async () => {
    expect((await request(app).get("/api/applications/received").set(bearer(rec))).body.applications).toHaveLength(1);
    expect((await request(app).get("/api/applications/received").set(bearer(rec2))).body.applications).toHaveLength(0);
    expect((await request(app).get("/api/applications/received").set(bearer(seeker))).status).toBe(403);
    expect((await request(app).get(`/api/applications/${appId}`).set(bearer(rec))).body.application.user.email).toBe("asha@example.com");
    expect((await request(app).get(`/api/applications/${appId}`).set(bearer(rec2))).status).toBe(404);
    expect((await request(app).get(`/api/applications/${appId}`).set(bearer(seeker2))).status).toBe(404);
    expect((await request(app).get(`/api/applications/${appId}`).set(bearer(seeker))).status).toBe(200);
  });
  it("filters received applications by status", async () => {
    await request(app).patch(`/api/applications/${appId}/status`).set(bearer(rec)).send({ status: "shortlisted" });
    expect((await request(app).get("/api/applications/received?status=shortlisted").set(bearer(rec))).body.applications).toHaveLength(1);
    expect((await request(app).get("/api/applications/received?status=rejected").set(bearer(rec))).body.applications).toHaveLength(0);
    expect((await request(app).get("/api/applications/received?status=bogus").set(bearer(rec))).status).toBe(400);
  });
  it("ranks only explicit AI criteria, explains data gaps, and omits candidate contact and resume fields", async () => {
    const secondId = (await apply(seeker2)).body.application._id as string;
    await User.updateOne({ email: "asha@example.com" }, { $set: { skills: ["Python"] } });
    const components = {
      text: { score: 100, weight: 0.4, effectiveWeight: 0.4, label: "Strong text overlap" },
      skills: { score: 80, weight: 0.3, effectiveWeight: 0.5, label: "Most skills match" },
      experience: { score: 60, weight: 0.2, effectiveWeight: 0.25, label: "Some experience match" },
      education: { score: 40, weight: 0.1, effectiveWeight: 0.25, label: "Partial qualification match" },
      preferences: { score: 100, weight: 0, effectiveWeight: 0, label: "Preference match" },
    };
    await Application.updateOne({ _id: appId }, { $set: {
      matchScore: 99, matchingSkills: ["Python"], missingSkills: ["MongoDB"],
      matchDetails: { verdict: "Excellent", textSimilarity: 1, components, missingSkillDetails: [], explanations: [], basis: { resumeAnalyzed: true, notes: [] }, computedAt: new Date() },
    } });
    const response = await request(app).get(`/api/applications/ranking?jobId=${jobId}`).set(bearer(rec));
    expect(response.status).toBe(200);
    expect(response.body.candidates).toHaveLength(2);
    expect(response.body.candidates[0]).toMatchObject({ applicationId: appId, rank: 1, score: 51 });
    expect(response.body.candidates[0].matchingSkills).toEqual(["Python"]);
    expect(response.body.candidates[0].missingSkills).toEqual(["MongoDB"]);
    expect(response.body.candidates[0].criteria.skills.score).toBe(50);
    expect(response.body.candidates[1]).toMatchObject({ applicationId: secondId, rank: 2, score: null, criteriaCoverage: "Insufficient comparison data" });
    expect(response.body.candidates[1].uncertainty).toContain("No structured AI experience or qualification comparison was stored for this application.");
    expect(JSON.stringify(response.body)).not.toContain("asha@example.com");
    expect(response.body.candidates[0].resume).toBeUndefined();
    expect(response.body.candidates[0].email).toBeUndefined();
    expect(response.body.explanation).toContain("Text similarity, candidate preferences, names, and contact details are excluded");
  });
  it("does not let a different company recruiter rank this job's applicants", async () => {
    await request(app).post("/api/companies").set(bearer(rec2)).send({ name: "Other Company" });
    const otherJobId = (await request(app).post("/api/jobs").set(bearer(rec2)).send({
      title: "Designer", description: "Design thoughtful product experiences for customers and collaborate with a cross-functional engineering team.", type: "full_time", location: "Remote", status: "published",
    })).body.job._id as string;
    await apply(seeker2, { jobId: otherJobId });
    expect((await request(app).get(`/api/applications/ranking?jobId=${jobId}`).set(bearer(rec2))).status).toBe(404);
    expect((await request(app).get(`/api/applications/ranking?jobId=${otherJobId}`).set(bearer(rec))).status).toBe(404);
  });
  it("omits saved experience and qualification scores when job criteria are newer", async () => {
    await Application.updateOne({ _id: appId }, { $set: { matchDetails: {
      verdict: "Good", textSimilarity: 0, components: {
        text: { score: 0, weight: 0.4, effectiveWeight: 0.4 }, skills: { score: 0, weight: 0.3, effectiveWeight: 0.3 },
        experience: { score: 85, weight: 0.2, effectiveWeight: 0.2, label: "Strong experience match" },
        education: { score: 75, weight: 0.1, effectiveWeight: 0.1, label: "Qualification match" },
        preferences: { score: 0, weight: 0, effectiveWeight: 0 },
      }, missingSkillDetails: [], explanations: [], basis: { resumeAnalyzed: false, notes: [] }, computedAt: new Date(Date.now() - 60_000),
    } } });
    await Job.updateOne({ _id: jobId }, { $set: { minExperienceYears: 4 } });
    const response = await request(app).get(`/api/applications/ranking?jobId=${jobId}`).set(bearer(rec));
    expect(response.status).toBe(200);
    expect(response.body.candidates[0].criteria.experience.score).toBeNull();
    expect(response.body.candidates[0].criteria.qualifications.score).toBeNull();
    expect(response.body.candidates[0].uncertainty).toContain("Job criteria changed after the saved comparison; experience and qualification scores are omitted as potentially stale.");
  });
  it("changes status, notifies the applicant, and blocks other recruiters and seekers", async () => {
    expect((await request(app).patch(`/api/applications/${appId}/status`).set(bearer(rec2)).send({ status: "selected" })).status).toBe(404);
    expect((await request(app).patch(`/api/applications/${appId}/status`).set(bearer(seeker)).send({ status: "selected" })).status).toBe(403);
    expect((await request(app).patch(`/api/applications/${appId}/status`).set(bearer(rec)).send({ status: "nonsense" })).status).toBe(400);
    const ok = await request(app).patch(`/api/applications/${appId}/status`).set(bearer(rec)).send({ status: "shortlisted" });
    expect(ok.body.application.status).toBe("shortlisted");
    const notes = (await request(app).get("/api/notifications").set(bearer(seeker))).body.notifications;
    expect(notes[0].type).toBe("application_status");
    expect(notes[0].title).toMatch(/shortlisted/i);
    expect(ok.body.application.statusHistory.map((e: { status: string }) => e.status)).toEqual(["applied", "shortlisted"]);
  });
  it("keeps tracker notes private and allows only the owner to update them", async () => {
    const saved = await request(app).patch(`/api/applications/${appId}/tracker`).set(bearer(seeker)).send({ notes: "Ask about the analytics team", followUpAt: new Date(Date.now() + 86400000).toISOString() });
    expect(saved.status).toBe(200);
    expect(saved.body.application.candidateTracker.notes).toBe("Ask about the analytics team");
    expect((await request(app).get(`/api/applications/${appId}`).set(bearer(rec))).body.application.candidateTracker).toBeUndefined();
    expect((await request(app).get("/api/applications/received").set(bearer(rec))).body.applications[0].candidateTracker).toBeUndefined();
    const statusUpdate = await request(app).patch(`/api/applications/${appId}/status`).set(bearer(rec)).send({ status: "reviewing" });
    expect(statusUpdate.body.application.candidateTracker).toBeUndefined();
    expect((await request(app).patch(`/api/applications/${appId}/tracker`).set(bearer(seeker2)).send({ notes: "private" })).status).toBe(404);
    expect((await request(app).patch(`/api/applications/${appId}/tracker`).set(bearer(rec)).send({ notes: "not allowed" })).status).toBe(403);
  });
  it("withdraws an active application with candidate-owned history and rejects recruiter withdrawal", async () => {
    expect((await request(app).patch(`/api/applications/${appId}/status`).set(bearer(rec)).send({ status: "withdrawn" })).status).toBe(400);
    const withdrawn = await request(app).post(`/api/applications/${appId}/withdraw`).set(bearer(seeker));
    expect(withdrawn.status).toBe(200);
    expect(withdrawn.body.application.status).toBe("withdrawn");
    expect(withdrawn.body.application.statusHistory[withdrawn.body.application.statusHistory.length - 1].actorType).toBe("candidate");
    expect((await request(app).post(`/api/applications/${appId}/withdraw`).set(bearer(seeker))).status).toBe(200);
  });
  it("dispatches a due in-app reminder once and respects the candidate preference", async () => {
    await Application.updateOne({ _id: appId }, { $set: { "candidateTracker.reminderEnabled": true, "candidateTracker.reminderAt": new Date(Date.now() - 1000), "candidateTracker.reminderChannel": "in_app" } });
    expect(await dispatchDueApplicationReminders()).toBe(1);
    expect(await dispatchDueApplicationReminders()).toBe(0);
    const owner = await Application.findById(appId).select("user").lean();
    expect(await Notification.countDocuments({ user: owner!.user, type: "application_reminder" })).toBe(1);
  });
  it("allows a candidate to clear optional dates and update reminder preferences", async () => {
    const set = await request(app).patch(`/api/applications/${appId}/tracker`).set(bearer(seeker)).send({ notes: "first", followUpAt: new Date(Date.now() + 86400000).toISOString() });
    expect(set.status).toBe(200);
    const cleared = await request(app).patch(`/api/applications/${appId}/tracker`).set(bearer(seeker)).send({ followUpAt: null, reminderAt: null, reminderEnabled: false });
    expect(cleared.status).toBe(200);
    expect(cleared.body.application.candidateTracker.followUpAt).toBeUndefined();
    expect((await request(app).patch("/api/users/me/notification-preferences").set(bearer(seeker)).send({ applicationRemindersInApp: false, applicationRemindersEmail: true })).status).toBe(200);
    expect((await request(app).get("/api/users/me/notification-preferences").set(bearer(seeker))).body.preferences).toEqual({
      applicationRemindersInApp: false,
      applicationRemindersEmail: true,
      jobAlertsInApp: true,
      jobAlertsEmail: true,
    });
  });
  it("deleting a job removes its applications and bookmarks", async () => {
    await request(app).post(`/api/saved-jobs/${jobId}`).set(bearer(seeker));
    await request(app).delete(`/api/jobs/${jobId}`).set(bearer(rec));
    expect(await Application.countDocuments({ job: jobId })).toBe(0);
    expect(await SavedJob.countDocuments({ job: jobId })).toBe(0);
  });
});

describe("saved jobs", () => {
  it("saves, lists, dedupes and removes", async () => {
    expect((await request(app).post(`/api/saved-jobs/${jobId}`).set(bearer(seeker))).status).toBe(201);
    expect((await request(app).post(`/api/saved-jobs/${jobId}`).set(bearer(seeker))).status).toBe(201);
    expect(await SavedJob.countDocuments({})).toBe(1);
    const list = await request(app).get("/api/saved-jobs").set(bearer(seeker));
    expect(list.body.jobs).toHaveLength(1);
    expect(list.body.jobs[0].company.name).toBe("Acme Tech");
    expect((await request(app).get("/api/saved-jobs").set(bearer(seeker2))).body.jobs).toHaveLength(0);
    await request(app).delete(`/api/saved-jobs/${jobId}`).set(bearer(seeker));
    expect((await request(app).get("/api/saved-jobs").set(bearer(seeker))).body.jobs).toHaveLength(0);
  });
  it("allows saving older published jobs without an isBlocked field", async () => {
    await Job.collection.updateOne({ _id: new mongoose.Types.ObjectId(jobId) }, { $unset: { isBlocked: "" } });
    expect((await request(app).get("/api/jobs")).body.jobs).toHaveLength(1);
    expect((await request(app).post(`/api/saved-jobs/${jobId}`).set(bearer(seeker))).status).toBe(201);
    expect((await request(app).get("/api/saved-jobs").set(bearer(seeker))).body.jobs).toHaveLength(1);
  });
  it("rejects recruiters, anonymous users, drafts and bad ids", async () => {
    expect((await request(app).post(`/api/saved-jobs/${jobId}`).set(bearer(rec))).status).toBe(403);
    expect((await request(app).get("/api/saved-jobs")).status).toBe(401);
    expect((await request(app).post("/api/saved-jobs/not-an-id").set(bearer(seeker))).status).toBe(404);
    await Job.updateOne({ _id: jobId }, { status: "draft" });
    expect((await request(app).post(`/api/saved-jobs/${jobId}`).set(bearer(seeker))).status).toBe(404);
  });
  it("hides a saved job once it is closed", async () => {
    await request(app).post(`/api/saved-jobs/${jobId}`).set(bearer(seeker));
    await Job.updateOne({ _id: jobId }, { status: "closed" });
    expect((await request(app).get("/api/saved-jobs").set(bearer(seeker))).body.jobs).toHaveLength(0);
  });
});

describe("notifications", () => {
  beforeEach(async () => { await apply(seeker); await apply(seeker2); });
  it("marks one read, marks all read, and never touches other users' notifications", async () => {
    const list = (await request(app).get("/api/notifications").set(bearer(rec))).body;
    expect(list.unreadCount).toBe(2);
    const id = list.notifications[0]._id;
    expect((await request(app).put(`/api/notifications/${id}/read`).set(bearer(seeker))).status).toBe(404); // someone else's
    expect((await request(app).put(`/api/notifications/${id}/read`).set(bearer(rec))).body.notification.isRead).toBe(true);
    expect((await request(app).get("/api/notifications/unread-count").set(bearer(rec))).body.unreadCount).toBe(1);
    expect((await request(app).put("/api/notifications/read-all").set(bearer(rec))).body.updated).toBe(1);
    expect((await request(app).get("/api/notifications/unread-count").set(bearer(rec))).body.unreadCount).toBe(0);
    expect((await request(app).get("/api/notifications/unread-count").set(bearer(seeker))).body.unreadCount).toBe(1);
    expect((await request(app).get("/api/notifications")).status).toBe(401);
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app";
import { registerVerified } from "./helpers/auth";
import { connectDB, disconnectDB } from "../src/config/db";
import { Application } from "../src/models/Application";
import { Company } from "../src/models/Company";
import { InterviewSchedule, InterviewSlotLock } from "../src/models/InterviewSchedule";
import { Job } from "../src/models/Job";
import { Notification } from "../src/models/Notification";
import { User } from "../src/models/User";

const app = createApp();
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const signup = (email: string, role: "job_seeker" | "recruiter") => registerVerified(app, { name: email.split("@")[0], email, password: "Pas123!x", role });
let recruiter: string, otherRecruiter: string, candidate: string, otherCandidate: string, jobId: string;
const nextSlot = (minutesFromNow = 90) => {
  const date = new Date(Date.now() + minutesFromNow * 60_000);
  date.setUTCSeconds(0, 0);
  date.setTime(Math.ceil(date.getTime() / 900_000) * 900_000);
  return date.toISOString();
};
const applicationFor = async (token: string, job = jobId) => (await request(app).post("/api/applications").set(bearer(token)).send({ jobId: job })).body.application._id as string;
const proposal = (slot: string) => ({ interviewType: "technical", durationMinutes: 30, timezone: "Asia/Kolkata", meetingInstructions: "Private call link: https://meet.example/private", slots: [slot] });

beforeAll(async () => { await connectDB(); await InterviewSchedule.init(); await InterviewSlotLock.init(); });
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); });
beforeEach(async () => {
  await Promise.all([User, Company, Job, Application, Notification, InterviewSchedule, InterviewSlotLock].map((model) => model.deleteMany({})));
  [recruiter, otherRecruiter, candidate, otherCandidate] = await Promise.all([signup("schedule-rec@example.com", "recruiter"), signup("schedule-other@example.com", "recruiter"), signup("schedule-candidate@example.com", "job_seeker"), signup("schedule-other-candidate@example.com", "job_seeker")]);
  await request(app).post("/api/companies").set(bearer(recruiter)).send({ name: "Scheduling Company" });
  jobId = (await request(app).post("/api/jobs").set(bearer(recruiter)).send({ title: "Platform Engineer", description: "Build platform tools and services for teams.", type: "full_time", location: "Remote", status: "published" })).body.job._id;
});

describe("interview scheduling", () => {
  it("proposes slots to an owned application and keeps private details out of public job data", async () => {
    const id = await applicationFor(candidate);
    const result = await request(app).put(`/api/applications/${id}/interview`).set(bearer(recruiter)).send(proposal(nextSlot()));
    expect(result.status).toBe(200);
    expect(result.body.interview.status).toBe("proposed");
    expect(result.body.interview.audit[0].action).toBe("proposed");
    expect((await request(app).get(`/api/jobs/${jobId}`)).text).not.toContain("meet.example/private");
    expect((await request(app).get(`/api/applications/${id}/interview`).set(bearer(otherRecruiter))).status).toBe(404);
    expect((await request(app).get(`/api/applications/${id}/interview`).set(bearer(otherCandidate))).status).toBe(404);
  });

  it("lists interview schedules only for the owning recruiter without candidate contact details", async () => {
    const id = await applicationFor(candidate);
    await request(app).put(`/api/applications/${id}/interview`).set(bearer(recruiter)).send(proposal(nextSlot()));
    const own = await request(app).get("/api/applications/interviews").set(bearer(recruiter));
    expect(own.status).toBe(200);
    expect(own.body.interviews).toHaveLength(1);
    expect(own.body.interviews[0].application.user.name).toBe("schedule-candidate");
    expect(JSON.stringify(own.body)).not.toContain("schedule-candidate@example.com");
    expect((await request(app).get("/api/applications/interviews").set(bearer(otherRecruiter))).body.interviews).toHaveLength(0);
    expect((await request(app).get("/api/applications/interviews").set(bearer(candidate))).status).toBe(403);
  });

  it("lets only the applicant accept, confirms the time and atomically blocks another overlapping booking", async () => {
    const appOne = await applicationFor(candidate);
    const appTwo = await applicationFor(otherCandidate);
    const slot = nextSlot();
    const proposed = await request(app).put(`/api/applications/${appOne}/interview`).set(bearer(recruiter)).send(proposal(slot));
    const rejectedPermission = await request(app).post(`/api/applications/${appOne}/interview/accept`).set(bearer(otherCandidate)).send({ slotId: proposed.body.interview.slots[0]._id });
    expect(rejectedPermission.status).toBe(404);
    const [first, racing] = await Promise.all([
      request(app).post(`/api/applications/${appOne}/interview/accept`).set(bearer(candidate)).send({ slotId: proposed.body.interview.slots[0]._id }),
      request(app).post(`/api/applications/${appOne}/interview/accept`).set(bearer(candidate)).send({ slotId: proposed.body.interview.slots[0]._id }),
    ]);
    expect([first.status, racing.status].sort()).toEqual([200, 409]);
    const secondProposal = await request(app).put(`/api/applications/${appTwo}/interview`).set(bearer(recruiter)).send(proposal(slot));
    const conflict = await request(app).post(`/api/applications/${appTwo}/interview/accept`).set(bearer(otherCandidate)).send({ slotId: secondProposal.body.interview.slots[0]._id });
    expect(conflict.status).toBe(409);
    expect((await request(app).get(`/api/applications/${appOne}/interview`).set(bearer(candidate))).body.interview.status).toBe("confirmed");
    expect(await InterviewSlotLock.countDocuments({ schedule: proposed.body.interview._id })).toBe(2);
  });

  it("cancels with an audit event, releases conflict locks and prevents unrelated cancellation", async () => {
    const id = await applicationFor(candidate);
    const proposed = await request(app).put(`/api/applications/${id}/interview`).set(bearer(recruiter)).send(proposal(nextSlot()));
    await request(app).post(`/api/applications/${id}/interview/accept`).set(bearer(candidate)).send({ slotId: proposed.body.interview.slots[0]._id });
    expect((await request(app).post(`/api/applications/${id}/interview/cancel`).set(bearer(otherCandidate)).send({ reason: "not mine" })).status).toBe(404);
    const cancelled = await request(app).post(`/api/applications/${id}/interview/cancel`).set(bearer(candidate)).send({ reason: "Need a different date" });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.interview.status).toBe("cancelled");
    expect(cancelled.body.interview.audit.at(-1).action).toBe("cancelled");
    expect(await InterviewSlotLock.countDocuments({ schedule: proposed.body.interview._id })).toBe(0);
  });

  it("releases a confirmed booking and records cancellation when the candidate withdraws", async () => {
    const id = await applicationFor(candidate);
    const proposed = await request(app).put(`/api/applications/${id}/interview`).set(bearer(recruiter)).send(proposal(nextSlot()));
    await request(app).post(`/api/applications/${id}/interview/accept`).set(bearer(candidate)).send({ slotId: proposed.body.interview.slots[0]._id });
    expect(await InterviewSlotLock.countDocuments({ schedule: proposed.body.interview._id })).toBeGreaterThan(0);
    expect((await request(app).post(`/api/applications/${id}/withdraw`).set(bearer(candidate))).status).toBe(200);
    const schedule = await InterviewSchedule.findById(proposed.body.interview._id).lean();
    expect(schedule?.status).toBe("cancelled");
    expect(schedule?.audit.at(-1)?.note).toBe("withdrawn");
    expect(await InterviewSlotLock.countDocuments({ schedule: proposed.body.interview._id })).toBe(0);
    expect((await request(app).get("/api/notifications").set(bearer(recruiter))).body.notifications[0].type).toBe("interview_update");
  });

  it("cancels a proposed schedule and notifies participants when the recruiter rejects the application", async () => {
    const id = await applicationFor(candidate);
    const proposed = await request(app).put(`/api/applications/${id}/interview`).set(bearer(recruiter)).send(proposal(nextSlot()));
    const closed = await request(app).patch(`/api/applications/${id}/status`).set(bearer(recruiter)).send({ status: "rejected" });
    expect(closed.status).toBe(200);
    const schedule = await InterviewSchedule.findById(proposed.body.interview._id).lean();
    expect(schedule?.status).toBe("cancelled");
    expect(schedule?.audit.at(-1)?.note).toBe("rejected");
    expect((await request(app).get(`/api/applications/${id}/interview`).set(bearer(candidate))).body.interview.status).toBe("cancelled");
  });

  it("rejects invalid timezones, past slots, non-owner proposals and exposes participant-only history", async () => {
    const id = await applicationFor(candidate);
    expect((await request(app).put(`/api/applications/${id}/interview`).set(bearer(otherRecruiter)).send(proposal(nextSlot()))).status).toBe(404);
    expect((await request(app).put(`/api/applications/${id}/interview`).set(bearer(recruiter)).send({ ...proposal(nextSlot()), timezone: "Mars/Olympus" })).status).toBe(400);
    expect((await request(app).put(`/api/applications/${id}/interview`).set(bearer(recruiter)).send(proposal(new Date(Date.now() - 60_000).toISOString()))).status).toBe(400);
    const mine = await request(app).get("/api/applications/mine/interviews").set(bearer(candidate));
    expect(mine.body.interviews).toHaveLength(0);
  });
});

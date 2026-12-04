import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app";
import { connectDB, disconnectDB } from "../src/config/db";
import { MockInterview } from "../src/models/MockInterview";
import { Notification } from "../src/models/Notification";
import { User } from "../src/models/User";
import { registerVerified } from "./helpers/auth";

const app = createApp();
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const signup = (email: string, role: "job_seeker" | "recruiter" = "job_seeker") => registerVerified(app, { name: email.split("@")[0], email, password: "Pas123!x", role });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const prompts = [
  { prompt: "How would you validate a dataset before analyzing it?", focus: "Data quality" },
  { prompt: "Describe a SQL query you would use to summarize records.", focus: "SQL" },
  { prompt: "How would you explain an unexpected trend to a stakeholder?", focus: "Communication" },
  { prompt: "When would a median be more useful than a mean?", focus: "Statistics" },
  { prompt: "How would you check whether a dashboard answers its users' needs?", focus: "Reporting" },
];
const generated = { questions: prompts };
const evaluated = {
  rubric: {
    relevance: { score: 4, rationale: "You directly address the validation task." },
    completeness: { score: 3, rationale: "You include a check but could explain more steps." },
    clarity: { score: 4, rationale: "The response is easy to follow." },
    structure: { score: 3, rationale: "The answer has a clear point but little sequence." },
  },
  strengths: ["You name a relevant check."],
  improvementPoints: ["Add what you would do with the result."],
  exampleAnswer: "I would [describe a real dataset], check [a specific issue], and then [explain an action based on what I found].",
};
function providerResponse(content: unknown, status = 200) {
  if (status !== 200) return json({ error: { message: "private provider diagnostics" } }, status);
  return json({ choices: [{ message: { content: JSON.stringify(content) } }] });
}

let seeker: string, other: string, recruiter: string;
let fetchMock: ReturnType<typeof vi.spyOn>;
let generationStatus = 200;
let nextEvaluationStatus = 200;
let evaluationCalls = 0;
const create = (token: string, input: object = { roleTitle: "Data Analyst", experienceLevel: "junior", interviewType: "technical", difficulty: "medium" }) => request(app).post("/api/mock-interviews").set(bearer(token)).send(input);
const answer = (token: string, id: string, questionId: string, value = "I would check nulls and duplicate rows, then document the issues I found.") => request(app).post(`/api/mock-interviews/${id}/answer`).set(bearer(token)).send({ questionId, answer: value });

beforeAll(async () => { await connectDB(); await MockInterview.init(); });
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); });
beforeEach(async () => {
  await Promise.all([User, MockInterview, Notification].map((model) => model.deleteMany({})));
  [seeker, other, recruiter] = await Promise.all([signup("interviewee@example.com"), signup("other@example.com"), signup("recruiter@example.com", "recruiter")]);
  generationStatus = 200;
  nextEvaluationStatus = 200;
  evaluationCalls = 0;
  vi.stubEnv("OPENAI_API_KEY", "test-only-secret");
  const realFetch = globalThis.fetch;
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (!String(input).startsWith("https://api.openai.com/")) return realFetch(input, init);
    const body = JSON.parse(String(init?.body)) as { messages: { role: string; content: string }[] };
    if (body.messages[0].content.includes("You create practical mock interview questions")) return providerResponse(generated, generationStatus);
    evaluationCalls += 1;
    if (nextEvaluationStatus !== 200) {
      const status = nextEvaluationStatus;
      nextEvaluationStatus = 200;
      return providerResponse({}, status);
    }
    return providerResponse(evaluated);
  });
});
afterEach(() => { fetchMock.mockRestore(); vi.unstubAllEnvs(); });

describe("mock interview session API", () => {
  it("creates a private session, evaluates text answers, completes it, and provides rubric progress summaries", async () => {
    const created = await create(seeker);
    expect(created.status).toBe(201);
    expect(created.headers["cache-control"]).toContain("no-store");
    expect(created.body.session).toMatchObject({ roleTitle: "Data Analyst", interviewType: "technical", difficulty: "medium", status: "in_progress" });
    expect(created.body.session.questions).toHaveLength(5);
    expect(created.body.session.user).toBeUndefined();
    const id = created.body.session._id as string;

    let current = created.body.session;
    for (const question of current.questions) {
      const submitted = await answer(seeker, id, question._id);
      expect(submitted.status).toBe(200);
      current = submitted.body.session;
      expect(current.questions.find((item: { _id: string }) => item._id === question._id).evaluation.rubric).toEqual(evaluated.rubric);
    }
    expect(current.status).toBe("completed");
    expect(current.scoreSummary).toMatchObject({ answeredCount: 5, questionCount: 5, averageScore: 3.5, rubricAverages: { relevance: 4, completeness: 3, clarity: 4, structure: 3 } });

    const history = await request(app).get("/api/mock-interviews").set(bearer(seeker));
    expect(history.status).toBe(200);
    expect(history.body.sessions).toHaveLength(1);
    expect(history.body.sessions[0].questions).toBeUndefined();
    expect(history.body.sessions[0].scoreSummary.averageScore).toBe(3.5);
    const detail = await request(app).get(`/api/mock-interviews/${id}`).set(bearer(seeker));
    expect(detail.body.session.questions[0].answer).toContain("nulls and duplicate rows");
    expect(detail.body.session.questions[0].evaluation.exampleAnswer).toContain("[describe a real dataset]");
    expect(evaluationCalls).toBe(5);
  });

  it("validates inputs, restricts access by role and owner, and hides foreign sessions with 404", async () => {
    expect((await request(app).get("/api/mock-interviews")).status).toBe(401);
    expect((await request(app).get("/api/mock-interviews").set(bearer(recruiter))).status).toBe(403);
    expect((await create(seeker, { roleTitle: "x", experienceLevel: "expert", interviewType: "technical", difficulty: "medium", extra: true })).status).toBe(400);
    const session = (await create(other)).body.session;
    expect((await request(app).get(`/api/mock-interviews/${session._id}`).set(bearer(seeker))).status).toBe(404);
    expect((await answer(seeker, session._id, session.questions[0]._id, "short")).status).toBe(400);
    expect((await request(app).post(`/api/mock-interviews/not-an-id/answer`).set(bearer(seeker)).send({ questionId: session.questions[0]._id, answer: "A sufficiently long answer here." })).status).toBe(404);
    expect((await MockInterview.find({ user: await User.findOne({ email: "other@example.com" }).then((u) => u!._id) })).length).toBe(1);
  });

  it("allows a failed answer evaluation to be retried without losing the session", async () => {
    const session = (await create(seeker)).body.session;
    nextEvaluationStatus = 429;
    const first = await answer(seeker, session._id, session.questions[0]._id);
    expect(first.status).toBe(503);
    expect(first.body.message).toMatch(/busy right now/i);
    expect((await MockInterview.findById(session._id))?.questions[0].answer).toBeUndefined();
    const retry = await answer(seeker, session._id, session.questions[0]._id);
    expect(retry.status).toBe(200);
    expect(retry.body.session.questions[0].evaluation).toBeDefined();
  });

  it("does not save a session when question generation is unavailable", async () => {
    generationStatus = 429;
    const response = await create(seeker);
    expect(response.status).toBe(503);
    expect(response.body.message).toMatch(/busy right now/i);
    expect(await MockInterview.countDocuments()).toBe(0);
  });

  it("rejects duplicate answers and does not let a different user submit into the session", async () => {
    const session = (await create(seeker)).body.session;
    const qid = session.questions[0]._id;
    expect((await answer(other, session._id, qid)).status).toBe(404);
    const duplicateRace = await Promise.all([answer(seeker, session._id, qid), answer(seeker, session._id, qid)]);
    expect(duplicateRace.map((result) => result.status).sort()).toEqual([200, 409]);
    expect((await answer(seeker, session._id, qid)).status).toBe(409);
    expect(evaluationCalls).toBe(1);
  });

  it("marks a session complete when its remaining different questions finish concurrently", async () => {
    const session = (await create(seeker)).body.session;
    for (const question of session.questions.slice(0, 3)) {
      const result = await answer(seeker, session._id, question._id);
      expect(result.status).toBe(200);
    }
    const finalAnswers = await Promise.all(session.questions.slice(3).map((question: { _id: string }) => answer(seeker, session._id, question._id)));
    expect(finalAnswers.every((result) => result.status === 200)).toBe(true);
    const final = await MockInterview.findById(session._id).lean();
    expect(final?.status).toBe("completed");
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import type { HydratedDocument } from "mongoose";
import type { IUser } from "../src/models/User";
import { env } from "../src/config/env";
import { evaluateMockInterviewAnswer, generateCareerGuidance, generateMockInterviewQuestions } from "../src/services/openai.service";
import { careerGuidanceSchema } from "../src/validators/careerAssistant.validators";

const candidate = {
  headline: "Junior software developer",
  skills: ["TypeScript", "React"],
  experience: [{ title: "Student developer", company: "Example Co", startDate: "2024-01", endDate: "", description: "Built a class project." }],
  education: [{ institution: "Example University", degree: "BSc", fieldOfStudy: "Computer Science", endYear: 2025 }],
  name: "Private Candidate",
  email: "private@example.test",
} as unknown as HydratedDocument<IUser>;

const guidance = {
  summary: "Your React and TypeScript experience is a useful start for a junior frontend role.",
  actionSteps: ["Build one accessible portfolio project.", "Practice explaining your project decisions.", "Add only measurable results you can verify."],
  interviewQuestions: ["How do you manage state in React?"],
  roadmap: [{ skill: "Testing", reason: "It complements your existing frontend skills.", steps: ["Learn component tests.", "Add tests to your portfolio project."] }],
};

function providerResponse(content: string, status = 200) {
  if (status !== 200) return new Response(JSON.stringify({ error: { message: "private provider diagnostic" } }), { status, headers: { "Content-Type": "application/json" } });
  return new Response(JSON.stringify({
    id: "chatcmpl_test", object: "chat.completion", created: 1, model: "gpt-4.1-mini",
    choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content, refusal: null } }],
    usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
  }), { status, headers: { "Content-Type": "application/json" } });
}

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("OpenAI career guidance service", () => {
  it("validates guidance input and rejects extra properties", () => {
    expect(careerGuidanceSchema.safeParse({ focus: "resume", goal: "Improve my resume" }).success).toBe(true);
    expect(careerGuidanceSchema.safeParse({ focus: "resume", goal: "ok" }).success).toBe(false);
    expect(careerGuidanceSchema.safeParse({ focus: "resume", goal: "Improve my resume", apiKey: "should-not-be-accepted" }).success).toBe(false);
  });

  it("uses the backend key and configured model, and returns validated guidance", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-only-secret");
    const fetchMock = vi.fn().mockResolvedValue(providerResponse(JSON.stringify(guidance)));
    vi.stubGlobal("fetch", fetchMock);

    const result = await generateCareerGuidance(candidate, {
      focus: "career", goal: "Move into a junior frontend developer role", targetRole: "Frontend developer", skills: ["Accessibility"],
    }, null);

    expect(result).toEqual(guidance);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const sent = JSON.parse(String(init.body)) as { model: string; messages: { role: string; content: string }[] };
    expect(sent.model).toBe(env.OPENAI_MODEL);
    expect(sent.messages[1].content).toContain("Move into a junior frontend developer role");
    expect(sent.messages[1].content).toContain("Accessibility");
    expect(sent.messages[1].content).not.toContain("private@example.test");
    expect(sent.messages[1].content).not.toContain("Private Candidate");
  });

  it("fails safely when the backend key is missing", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(generateCareerGuidance(candidate, { focus: "career", goal: "Find a first developer role" }, null))
      .rejects.toMatchObject({ statusCode: 503, message: "Career guidance is not configured yet." });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps provider rate limits to a generic client-safe error", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-only-secret");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(providerResponse("", 429)));

    await expect(generateCareerGuidance(candidate, { focus: "interview", goal: "Prepare for a junior developer interview" }, null))
      .rejects.toMatchObject({ statusCode: 503, message: "Career guidance is busy right now. Please try again shortly." });
  });

  it("does not expose provider authentication diagnostics", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-only-secret");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(providerResponse("", 401)));

    await expect(generateCareerGuidance(candidate, { focus: "career", goal: "Plan a career change" }, null))
      .rejects.toMatchObject({ statusCode: 503, message: "Career guidance is temporarily unavailable." });
  });

  it("maps provider timeouts to a safe timeout response", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-only-secret");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("private provider diagnostic", "AbortError")));

    await expect(generateCareerGuidance(candidate, { focus: "career", goal: "Plan a career change" }, null))
      .rejects.toMatchObject({ statusCode: 504, message: "Career guidance took too long. Please try again." });
  });

  it("rejects unreadable or malformed model output without returning provider content", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-only-secret");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(providerResponse("not json")));

    await expect(generateCareerGuidance(candidate, { focus: "resume", goal: "Improve my current resume" }, null))
      .rejects.toMatchObject({ statusCode: 502, message: "Career guidance returned an unreadable response. Please try again." });
  });
});

describe("OpenAI mock interview service", () => {
  const request = { roleTitle: "Data Analyst", experienceLevel: "junior" as const, interviewType: "technical" as const, difficulty: "medium" as const };
  const questions = { questions: [
    { prompt: "How would you validate a dataset before analysis?", focus: "Data quality" },
    { prompt: "Explain a SQL query you use to summarize data.", focus: "SQL" },
    { prompt: "How do you communicate an unexpected result?", focus: "Communication" },
    { prompt: "When would you choose a median over a mean?", focus: "Statistics" },
    { prompt: "How would you check whether a dashboard is useful?", focus: "Reporting" },
  ] };
  const evaluation = {
    rubric: Object.fromEntries(["relevance", "completeness", "clarity", "structure"].map((key) => [key, { score: 4, rationale: `The answer gives a relevant ${key} detail.` }])),
    strengths: ["You state the goal clearly."], improvementPoints: ["Add one concrete step."],
    exampleAnswer: "I would [describe a real example], then [explain an action I took].",
  };

  it("generates validated questions from only the selected interview settings", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-only-secret");
    const fetchMock = vi.fn().mockResolvedValue(providerResponse(JSON.stringify(questions)));
    vi.stubGlobal("fetch", fetchMock);
    await expect(generateMockInterviewQuestions(request)).resolves.toHaveLength(5);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const sent = JSON.parse(String(init.body)) as { model: string; messages: { role: string; content: string }[] };
    expect(sent.model).toBe(env.OPENAI_MODEL);
    expect(sent.messages[1].content).toContain("Data Analyst");
    expect(sent.messages[1].content).toContain("technical");
  });

  it("evaluates only answer content using the four bounded rubrics and returns an illustrative sample", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-only-secret");
    const fetchMock = vi.fn().mockResolvedValue(providerResponse(JSON.stringify(evaluation)));
    vi.stubGlobal("fetch", fetchMock);
    const answer = await evaluateMockInterviewAnswer({ ...request, question: questions.questions[0].prompt, focus: "Data quality", answer: "I would inspect nulls and duplicates before starting the analysis." });
    expect(answer.rubric.relevance.score).toBe(4);
    expect(answer.exampleAnswer).toContain("[describe a real example]");
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const sent = JSON.parse(String(init.body)) as { messages: { role: string; content: string }[] };
    expect(sent.messages[0].content).toMatch(/personality, honesty/);
    expect(sent.messages[1].content).toContain("inspect nulls and duplicates");
  });

  it("rejects malformed question and evaluation output and maps provider errors generically", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-only-secret");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(providerResponse(JSON.stringify({ questions: [{ prompt: "only one" }] }))));
    await expect(generateMockInterviewQuestions(request)).rejects.toMatchObject({ statusCode: 502 });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(providerResponse("{}", 429)));
    await expect(evaluateMockInterviewAnswer({ ...request, question: "Tell me about a time you checked data quality.", focus: "Data quality", answer: "I reviewed a dataset before analysis." }))
      .rejects.toMatchObject({ statusCode: 503, message: "Mock interview feedback is busy right now. Please try again shortly." });
  });
});

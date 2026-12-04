import { Types } from "mongoose";
import { MockInterview, RubricKey } from "../models/MockInterview";
import { evaluateMockInterviewAnswer, generateMockInterviewQuestions } from "../services/openai.service";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { createMockInterviewSchema, mockInterviewHistoryQuerySchema, submitMockInterviewAnswerSchema } from "../validators/mockInterview.validators";

const RUBRIC_KEYS: RubricKey[] = ["relevance", "completeness", "clarity", "structure"];

function scoreSummary(questions: { evaluation?: { rubric: Record<RubricKey, { score: number }> } }[]) {
  const rated = questions.filter((question) => question.evaluation);
  const rubricAverages = Object.fromEntries(RUBRIC_KEYS.map((key) => {
    const values = rated.map((question) => question.evaluation!.rubric[key].score);
    return [key, values.length ? Math.round((values.reduce((sum, score) => sum + score, 0) / values.length) * 10) / 10 : null];
  })) as Record<RubricKey, number | null>;
  const allScores = RUBRIC_KEYS.flatMap((key) => rated.map((question) => question.evaluation!.rubric[key].score));
  return {
    answeredCount: rated.length,
    questionCount: questions.length,
    averageScore: allScores.length ? Math.round((allScores.reduce((sum, score) => sum + score, 0) / allScores.length) * 10) / 10 : null,
    rubricAverages,
  };
}

function sessionForOwner(session: { toObject?: () => Record<string, unknown> } | Record<string, unknown>) {
  const value = "toObject" in session && typeof session.toObject === "function" ? session.toObject() : { ...session };
  delete value.user;
  delete value.__v;
  return value;
}

function sessionPayload(session: Parameters<typeof scoreSummary>[0] extends never ? never : { toObject?: () => Record<string, unknown>; questions: Parameters<typeof scoreSummary>[0] } | (Record<string, unknown> & { questions: Parameters<typeof scoreSummary>[0] })) {
  return { ...sessionForOwner(session), scoreSummary: scoreSummary(session.questions) };
}

function idOr404(id: string) {
  if (!Types.ObjectId.isValid(id)) throw ApiError.notFound("Mock interview not found.");
}

/** POST /api/mock-interviews. The session is stored only after valid AI questions are returned. */
export const createMockInterview = asyncHandler(async (req, res) => {
  const input = createMockInterviewSchema.parse(req.body);
  const questions = await generateMockInterviewQuestions(input);
  const session = await MockInterview.create({ user: req.user!._id, ...input, questions, status: "in_progress", startedAt: new Date() });
  res.status(201).json({ success: true, session: sessionPayload(session) });
});

/** GET /api/mock-interviews returns only the signed-in candidate's session summaries, never answer text. */
export const listMockInterviews = asyncHandler(async (req, res) => {
  const parsed = mockInterviewHistoryQuerySchema.safeParse({ limit: req.query.limit });
  if (!parsed.success) throw ApiError.badRequest("Invalid interview history request.");
  const sessions = await MockInterview.find({ user: req.user!._id })
    .sort({ createdAt: -1, _id: -1 }).limit(parsed.data.limit)
    .select("roleTitle experienceLevel interviewType difficulty status startedAt completedAt createdAt questions.evaluation.rubric")
    .lean();
  res.json({ success: true, sessions: sessions.map((session) => {
    const { questions, ...summary } = session;
    return { ...summary, scoreSummary: scoreSummary(questions) };
  }) });
});

/** GET /api/mock-interviews/:id. Ownership is part of the lookup, so foreign ids return 404. */
export const getMockInterview = asyncHandler(async (req, res) => {
  idOr404(req.params.id);
  const session = await MockInterview.findOne({ _id: req.params.id, user: req.user!._id }).lean();
  if (!session) throw ApiError.notFound("Mock interview not found.");
  res.json({ success: true, session: sessionPayload(session) });
});

/** POST /api/mock-interviews/:id/answer atomically claims one answer before spending a model call. */
export const submitMockInterviewAnswer = asyncHandler(async (req, res) => {
  idOr404(req.params.id);
  const input = submitMockInterviewAnswerSchema.parse(req.body);
  const session = await MockInterview.findOne({ _id: req.params.id, user: req.user!._id });
  if (!session) throw ApiError.notFound("Mock interview not found.");
  if (session.status !== "in_progress") throw ApiError.conflict("This interview is already complete.");

  const question = session.questions.find((item) => item._id.equals(input.questionId));
  if (!question) throw ApiError.notFound("Interview question not found.");
  if (question.evaluation || question.answer) throw ApiError.conflict("This question has already been submitted.");

  const claimed = await MockInterview.findOneAndUpdate(
    { _id: session._id, user: req.user!._id, status: "in_progress", questions: { $elemMatch: { _id: question._id, answer: { $exists: false }, evaluation: { $exists: false } } } },
    { $set: { "questions.$.answer": input.answer, "questions.$.answeredAt": new Date() } },
    { new: true, runValidators: true },
  );
  if (!claimed) throw ApiError.conflict("This question is already being evaluated or was submitted.");

  let evaluation;
  try {
    evaluation = await evaluateMockInterviewAnswer({
      roleTitle: session.roleTitle,
      experienceLevel: session.experienceLevel,
      interviewType: session.interviewType,
      difficulty: session.difficulty,
      question: question.prompt,
      focus: question.focus,
      answer: input.answer,
    });
  } catch (error) {
    await MockInterview.updateOne(
      { _id: session._id, user: req.user!._id, questions: { $elemMatch: { _id: question._id, answer: input.answer, evaluation: { $exists: false } } } },
      { $unset: { "questions.$.answer": 1, "questions.$.answeredAt": 1 } },
    ).catch(() => undefined);
    throw error;
  }

  const completed = claimed.questions.every((item) => item._id.equals(question._id) || Boolean(item.evaluation));
  const saved = await MockInterview.findOneAndUpdate(
    { _id: session._id, user: req.user!._id, status: "in_progress", questions: { $elemMatch: { _id: question._id, answer: input.answer, evaluation: { $exists: false } } } },
    { $set: {
      "questions.$.evaluation": { ...evaluation, evaluatedAt: new Date() },
      ...(completed ? { status: "completed", completedAt: new Date() } : {}),
    } },
    { new: true, runValidators: true },
  ).lean();
  if (!saved) throw ApiError.conflict("The submitted answer could not be saved. Please reload the interview.");
  const completedSession = saved.status === "completed" ? saved : await MockInterview.findOneAndUpdate(
    { _id: session._id, user: req.user!._id, status: "in_progress", questions: { $not: { $elemMatch: { evaluation: { $exists: false } } } } },
    { $set: { status: "completed", completedAt: new Date() } },
    { new: true },
  ).lean();
  const finalSession = completedSession ?? saved;
  res.json({ success: true, session: sessionPayload(finalSession) });
});

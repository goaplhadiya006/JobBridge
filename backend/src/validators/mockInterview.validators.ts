import { z } from "zod";
import { MOCK_INTERVIEW_DIFFICULTIES, MOCK_INTERVIEW_EXPERIENCE, MOCK_INTERVIEW_TYPES } from "../models/MockInterview";

export const createMockInterviewSchema = z.object({
  roleTitle: z.string().trim().min(2).max(120),
  experienceLevel: z.enum(MOCK_INTERVIEW_EXPERIENCE),
  interviewType: z.enum(MOCK_INTERVIEW_TYPES),
  difficulty: z.enum(MOCK_INTERVIEW_DIFFICULTIES),
}).strict();

export const submitMockInterviewAnswerSchema = z.object({
  questionId: z.string().regex(/^[\da-f]{24}$/i),
  answer: z.string().trim().min(10, "Write at least 10 characters before submitting.").max(4000),
}).strict();

export const mockInterviewHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
}).strict();

export type CreateMockInterviewRequest = z.infer<typeof createMockInterviewSchema>;
export type SubmitMockInterviewAnswerRequest = z.infer<typeof submitMockInterviewAnswerSchema>;

import axios from "axios";
import { api } from "./api";

export type InterviewType = "hr" | "technical" | "behavioral";
export type InterviewDifficulty = "easy" | "medium" | "hard";
export type InterviewExperience = "fresher" | "junior" | "mid" | "senior";
export type RubricKey = "relevance" | "completeness" | "clarity" | "structure";
export interface RubricRating { score: number; rationale: string }
export interface InterviewEvaluation {
  rubric: Record<RubricKey, RubricRating>;
  strengths: string[];
  improvementPoints: string[];
  exampleAnswer: string;
  evaluatedAt: string;
}
export interface InterviewQuestion {
  _id: string;
  prompt: string;
  focus: string;
  answer?: string;
  evaluation?: InterviewEvaluation;
  answeredAt?: string;
}
export interface InterviewScoreSummary {
  answeredCount: number;
  questionCount: number;
  averageScore: number | null;
  rubricAverages: Record<RubricKey, number | null>;
}
export interface MockInterviewSession {
  _id: string;
  roleTitle: string;
  experienceLevel: InterviewExperience;
  interviewType: InterviewType;
  difficulty: InterviewDifficulty;
  questions: InterviewQuestion[];
  status: "in_progress" | "completed";
  startedAt: string;
  completedAt?: string;
  createdAt: string;
  scoreSummary: InterviewScoreSummary;
}
export type MockInterviewHistoryItem = Omit<MockInterviewSession, "questions" | "updatedAt">;

function clientError(error: unknown): Error {
  if (axios.isAxiosError(error) && error.response) {
    const data = error.response.data as { message?: string };
    return new Error(data.message ?? "Mock interview service is temporarily unavailable.");
  }
  return new Error("Can't reach the server. Check that the backend is running.");
}

export async function listMockInterviewsRequest(): Promise<MockInterviewHistoryItem[]> {
  try { return (await api.get<{ sessions: MockInterviewHistoryItem[] }>("/mock-interviews")).data.sessions; }
  catch (error) { throw clientError(error); }
}

export async function getMockInterviewRequest(id: string): Promise<MockInterviewSession> {
  try { return (await api.get<{ session: MockInterviewSession }>(`/mock-interviews/${id}`)).data.session; }
  catch (error) { throw clientError(error); }
}

export async function createMockInterviewRequest(input: {
  roleTitle: string; experienceLevel: InterviewExperience; interviewType: InterviewType; difficulty: InterviewDifficulty;
}): Promise<MockInterviewSession> {
  try { return (await api.post<{ session: MockInterviewSession }>("/mock-interviews", input, { timeout: 35000 })).data.session; }
  catch (error) { throw clientError(error); }
}

export async function submitMockInterviewAnswerRequest(id: string, input: { questionId: string; answer: string }): Promise<MockInterviewSession> {
  try { return (await api.post<{ session: MockInterviewSession }>(`/mock-interviews/${id}/answer`, input, { timeout: 35000 })).data.session; }
  catch (error) { throw clientError(error); }
}

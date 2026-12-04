import axios from "axios";
import { api } from "./api";

export type CareerGuidanceFocus = "career" | "resume" | "interview" | "roadmap";

export interface CareerGuidance {
  summary: string;
  actionSteps: string[];
  interviewQuestions: string[];
  roadmap: { skill: string; reason: string; steps: string[] }[];
}

export async function requestCareerGuidance(input: {
  focus: CareerGuidanceFocus;
  goal: string;
  targetRole?: string;
  skills?: string[];
}): Promise<CareerGuidance> {
  try {
    const response = await api.post<{ success: true; guidance: CareerGuidance }>("/career-assistant/guidance", input, { timeout: 30_000 });
    return response.data.guidance;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response) {
      const data = error.response.data as { message?: string };
      throw new Error(data.message ?? "Career guidance is temporarily unavailable. Please try again.");
    }
    throw new Error("Can't reach the server. Check that the backend is running.");
  }
}

import { api } from "./api";
import type { CareerRoadmap } from "@/types";

export type RoadmapTarget = { kind: "role"; roleTitle: string } | { kind: "job"; jobId: string };
export const listCareerRoadmapsRequest = () => api.get<{ roadmaps: CareerRoadmap[] }>("/career-roadmaps").then((r) => r.data.roadmaps);
export const createCareerRoadmapRequest = (target: RoadmapTarget, hoursPerWeek: number) =>
  api.post<{ roadmap: CareerRoadmap }>("/career-roadmaps", { target, hoursPerWeek }).then((r) => r.data.roadmap);
export const updateCareerRoadmapRequest = (id: string, input: { title?: string; hoursPerWeek?: number; status?: "active" | "paused"; milestoneId?: string; completed?: boolean; notes?: string }) =>
  api.patch<{ roadmap: CareerRoadmap }>(`/career-roadmaps/${id}`, input).then((r) => r.data.roadmap);
export const recalculateCareerRoadmapRequest = (id: string) => api.post<{ roadmap: CareerRoadmap }>(`/career-roadmaps/${id}/recalculate`).then((r) => r.data.roadmap);
export const deleteCareerRoadmapRequest = (id: string) => api.delete(`/career-roadmaps/${id}`);

import { api } from "./api";

export type JobAlert = {
  _id: string; title: string; skills: string[]; location: string; workplaceType: "any" | "remote" | "hybrid" | "onsite";
  experienceLevel: string; employmentType: string; salary: { min?: number; max?: number; currency: string; period: "month" | "year" } | null;
  frequency: "daily" | "weekly"; inAppEnabled: boolean; emailEnabled: boolean; emailUnsubscribed: boolean;
  status: "active" | "paused"; createdAt: string; updatedAt: string;
};

export type JobAlertInput = Omit<JobAlert, "_id" | "emailUnsubscribed" | "createdAt" | "updatedAt">;
export const listJobAlertsRequest = () => api.get<{ alerts: JobAlert[] }>("/job-alerts").then((response) => response.data.alerts);
export const createJobAlertRequest = (data: JobAlertInput) => api.post<{ alert: JobAlert }>("/job-alerts", data).then((response) => response.data.alert);
export const updateJobAlertRequest = (id: string, data: Partial<JobAlertInput>) => api.patch<{ alert: JobAlert }>(`/job-alerts/${id}`, data).then((response) => response.data.alert);
export const deleteJobAlertRequest = (id: string) => api.delete(`/job-alerts/${id}`);
export const unsubscribeJobAlertRequest = (id: string, token: string) => api.post(`/job-alerts/${id}/unsubscribe`, { token });

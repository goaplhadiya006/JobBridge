import { api } from "./api";
import type { AppNotification, Application, ApplicationStatus, CandidateRankingResult, Job, Pagination } from "@/types";

export const applyRequest = (jobId: string, coverLetter?: string, resumeId?: string) =>
  api.post<{ application: Application }>("/applications", { jobId, resumeId: resumeId || undefined, coverLetter: coverLetter?.trim() || undefined }).then((r) => r.data.application);
export const myApplicationsRequest = (page = 1, params: { status?: string; q?: string } = {}) =>
  api.get<{ applications: Application[]; pagination: Pagination }>("/applications/mine", { params: { page, ...params } }).then((r) => r.data);
export type MyApplicationSummary = { total: number; statuses: Record<ApplicationStatus, number>; recentApplications: Application[] };
export const myApplicationSummaryRequest = () => api.get<MyApplicationSummary>("/applications/mine/summary").then((r) => r.data);
export const updateApplicationTrackerRequest = (id: string, data: { notes?: string; followUpAt?: string | null; reminderAt?: string | null; reminderChannel?: "in_app" | "email" | "both"; reminderEnabled?: boolean }) =>
  api.patch<{ application: Application }>(`/applications/${id}/tracker`, data).then((r) => r.data.application);
export const withdrawApplicationRequest = (id: string) => api.post<{ application: Application }>(`/applications/${id}/withdraw`).then((r) => r.data.application);
export type NotificationPreferences = { applicationRemindersInApp: boolean; applicationRemindersEmail: boolean; jobAlertsInApp: boolean; jobAlertsEmail: boolean };
export const notificationPreferencesRequest = () => api.get<{ preferences: NotificationPreferences }>("/users/me/notification-preferences").then((r) => r.data.preferences);
export const updateNotificationPreferencesRequest = (preferences: Partial<NotificationPreferences>) => api.patch<{ preferences: NotificationPreferences }>("/users/me/notification-preferences", preferences).then((r) => r.data.preferences);
export const receivedApplicationsRequest = (params: { jobId?: string; status?: string; sort?: string; page?: number }) =>
  api.get<{ applications: Application[]; pagination: Pagination }>("/applications/received", { params: Object.fromEntries(Object.entries(params).filter(([, v]) => v)) }).then((r) => r.data);
export const archiveReceivedApplicationRequest = (id: string) =>
  api.delete<{ message: string }>(`/applications/received/${id}`).then((r) => r.data);
export const rankApplicationsRequest = (params: { jobId: string; status?: string; sort?: "fit" | "recent"; page?: number }) =>
  api.get<CandidateRankingResult>("/applications/ranking", { params: Object.fromEntries(Object.entries(params).filter(([, v]) => v)) }).then((r) => r.data);
export const getApplicationRequest = (id: string) => api.get<{ application: Application }>(`/applications/${id}`).then((r) => r.data.application);
export const setApplicationStatusRequest = (id: string, status: ApplicationStatus) =>
  api.patch<{ application: Application }>(`/applications/${id}/status`, { status }).then((r) => r.data.application);

export type InterviewSlot = { _id: string; startAt: string };
export type InterviewSchedule = {
  _id: string; application: string; candidate: string; recruiter: string; interviewType: "hr" | "technical" | "behavioral" | "other";
  durationMinutes: number; timezone: string; meetingInstructions: string; slots: InterviewSlot[]; selectedSlot?: string;
  status: "proposed" | "confirmed" | "cancelled" | "completed"; audit: { actor: string; action: string; at: string; note?: string; previousSlot?: string; selectedSlot?: string }[];
};
export const myInterviewsRequest = () => api.get<{ interviews: InterviewSchedule[] }>("/applications/mine/interviews").then((r) => r.data.interviews);
export type RecruiterInterview = InterviewSchedule & { application: { _id: string; status: ApplicationStatus; user: { _id: string; name: string; headline?: string } | string; job: { _id: string; title: string; company: { name: string } | string } | string } | string };
export const recruiterInterviewsRequest = () => api.get<{ interviews: RecruiterInterview[] }>("/applications/interviews").then((r) => r.data.interviews);
export const getInterviewRequest = (id: string) => api.get<{ interview: InterviewSchedule | null }>(`/applications/${id}/interview`).then((r) => r.data.interview);
export const proposeInterviewRequest = (id: string, data: { interviewType: InterviewSchedule["interviewType"]; durationMinutes: number; timezone: string; meetingInstructions: string; slots: string[]; note?: string }) => api.put<{ interview: InterviewSchedule }>(`/applications/${id}/interview`, data).then((r) => r.data.interview);
export const acceptInterviewRequest = (id: string, slotId: string) => api.post<{ interview: InterviewSchedule }>(`/applications/${id}/interview/accept`, { slotId }).then((r) => r.data.interview);
export const cancelInterviewRequest = (id: string, reason?: string) => api.post<{ interview: InterviewSchedule }>(`/applications/${id}/interview/cancel`, { reason }).then((r) => r.data.interview);

export const rescoreApplicationRequest = (id: string) =>
  api.post<{ application: Application }>(`/applications/${id}/rescore`, undefined, { timeout: 20000 }).then((r) => r.data.application);

export const savedJobsRequest = () => api.get<{ jobs: Job[] }>("/saved-jobs").then((r) => r.data.jobs);
export const saveJobRequest = (jobId: string) => api.post(`/saved-jobs/${jobId}`);
export const unsaveJobRequest = (jobId: string) => api.delete(`/saved-jobs/${jobId}`);

export const notificationsRequest = (page = 1) =>
  api.get<{ notifications: AppNotification[]; unreadCount: number; pagination: Pagination }>("/notifications", { params: { page } }).then((r) => r.data);
export const unreadCountRequest = () => api.get<{ unreadCount: number }>("/notifications/unread-count").then((r) => r.data.unreadCount);
export const markReadRequest = (id: string) => api.put(`/notifications/${id}/read`);
export const markAllReadRequest = () => api.put("/notifications/read-all");

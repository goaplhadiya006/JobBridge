import { api } from "./api";
import type {
  AdminAnalytics, AdminApplicationRow, AdminCompanyRow, AdminJobRow, AdminOverview, AdminSkill, AdminUserRow, ActivityEntry,
  ApplicationStatus, ContactMessageRow, Job, MessageStatus, Pagination,
} from "@/types";

export interface Page<T> { items: T[]; pagination: Pagination }
type Params = Record<string, string | number | undefined>;
const clean = (p: Params) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== ""));

async function list<T, K extends string>(path: string, key: K, params: Params): Promise<Page<T>> {
  const r = await api.get<Record<K, T[]> & { pagination: Pagination }>(`/admin${path}`, { params: clean(params) });
  return { items: r.data[key], pagination: r.data.pagination };
}

export const overviewRequest = () => api.get<AdminOverview>("/admin/overview").then((r) => r.data);
export const analyticsRequest = (days: number) => api.get<AdminAnalytics>("/admin/analytics", { params: { days }, timeout: 30000 }).then((r) => r.data);

export const usersRequest = (p: Params) => list<AdminUserRow, "users">("/users", "users", p);
export const blockUserRequest = (id: string, blocked: boolean) => api.patch(`/admin/users/${id}/block`, { blocked }).then((r) => r.data);

export const companiesRequest = (p: Params) => list<AdminCompanyRow, "companies">("/companies", "companies", p);
export const moderateCompanyRequest = (id: string, change: { isBlocked?: boolean; isVerified?: boolean }) => api.patch(`/admin/companies/${id}`, change).then((r) => r.data);

export const adminJobsRequest = (kind: "jobs" | "internships", p: Params) => list<AdminJobRow, "jobs">(`/${kind}`, "jobs", p);
export const moderateJobRequest = (id: string, isBlocked: boolean) => api.patch<{ job: Job }>(`/admin/jobs/${id}/moderation`, { isBlocked }).then((r) => r.data);
export const deleteJobRequest = (id: string) => api.delete(`/jobs/${id}`).then((r) => r.data); // existing endpoint; admins may delete any job

export const adminApplicationsRequest = (p: Params) => list<AdminApplicationRow, "applications">("/applications", "applications", p);
export const setApplicationStatusRequest = (id: string, status: ApplicationStatus) => api.patch(`/applications/${id}/status`, { status }).then((r) => r.data); // existing endpoint; admins allowed

export type SkillsPage = Page<AdminSkill> & { categories: { category: string; count: number }[] };
export async function skillsRequest(p: Params): Promise<SkillsPage> {
  const r = await api.get<{ skills: AdminSkill[]; pagination: Pagination; categories: { category: string; count: number }[] }>("/admin/skills", { params: clean(p) });
  return { items: r.data.skills, pagination: r.data.pagination, categories: r.data.categories };
}
export type SkillInput = { name: string; category: string; aliases: string[]; isActive: boolean };
export const createSkillRequest = (d: SkillInput) => api.post<{ skill: AdminSkill }>("/admin/skills", d).then((r) => r.data.skill);
export const updateSkillRequest = (id: string, d: Partial<SkillInput>) => api.put<{ skill: AdminSkill }>(`/admin/skills/${id}`, d).then((r) => r.data.skill);
export const deleteSkillRequest = (id: string) => api.delete(`/admin/skills/${id}`).then((r) => r.data);
export const exportSkillsRequest = () => api.get<unknown>("/admin/skills/export").then((r) => r.data);

export type MessagesPage = Page<ContactMessageRow> & { counts: Record<MessageStatus, number> };
export async function messagesRequest(p: Params): Promise<MessagesPage> {
  const r = await api.get<{ messages: ContactMessageRow[]; pagination: Pagination; counts: Record<MessageStatus, number> }>("/admin/messages", { params: clean(p) });
  return { items: r.data.messages, pagination: r.data.pagination, counts: r.data.counts };
}
export const setMessageStatusRequest = (id: string, status: MessageStatus) => api.patch(`/admin/messages/${id}`, { status }).then((r) => r.data);
export const deleteMessageRequest = (id: string) => api.delete(`/admin/messages/${id}`).then((r) => r.data);

export type ActivityPage = Page<ActivityEntry> & { actions: string[] };
export async function activityRequest(p: Params): Promise<ActivityPage> {
  const r = await api.get<{ entries: ActivityEntry[]; pagination: Pagination; actions: string[] }>("/admin/activity", { params: clean(p) });
  return { items: r.data.entries, pagination: r.data.pagination, actions: r.data.actions };
}

export const sendContactRequest = (d: { name: string; email: string; subject: string; message: string }) => api.post<{ message: string }>("/contact", d).then((r) => r.data);

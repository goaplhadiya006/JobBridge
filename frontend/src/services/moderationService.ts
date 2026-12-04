import { api } from "./api";

export type ReportReason = "fake_company" | "misleading_listing" | "payment_request" | "personal_data" | "duplicate" | "other";
export type ReportTarget = "job" | "company";
export interface ReportInput { targetType: ReportTarget; targetId: string; reason: ReportReason; details?: string }
export interface ModerationHistory { status: string; note?: string; actor?: string | { name?: string; role?: string }; changedAt: string }
export interface CompanyVerificationRequest {
  _id: string; status: "pending" | "approved" | "rejected"; documentName: string; requestNote?: string; decisionNote?: string;
  history: ModerationHistory[]; createdAt: string; updatedAt: string;
}
export interface VerificationQueueItem extends CompanyVerificationRequest {
  company: { _id: string; name: string; slug: string; website?: string; isVerified: boolean };
  submittedBy: { name: string; email: string };
  reviewSignals: string[];
}
export interface ModerationReport {
  _id: string; targetType: ReportTarget; target: string | { _id: string; title?: string; name?: string; location?: string; slug?: string; company?: { name: string; slug: string } }; reason: ReportReason; details?: string;
  status: "pending" | "in_review" | "actioned" | "dismissed"; moderationNote?: string; history: ModerationHistory[];
  reporter: { name: string; email: string }; createdAt: string; reviewSignals: string[];
}
export interface Page<T> { items: T[]; pagination: { page: number; limit: number; total: number; pages: number } }

export const createModerationReport = (input: ReportInput) => api.post("/reports", input).then((r) => r.data.report);
export const myVerificationRequest = () => api.get<{ request: CompanyVerificationRequest | null }>("/company-verification/mine").then((r) => r.data.request);
export const submitVerificationRequest = async (file: File, note: string) => {
  const form = new FormData(); form.append("document", file); form.append("note", note);
  return api.post<{ request: CompanyVerificationRequest }>("/company-verification/mine", form).then((r) => r.data.request);
};
const clean = (p: Record<string, string | number | undefined>) => Object.fromEntries(Object.entries(p).filter(([, value]) => value !== undefined && value !== ""));
export const adminVerifications = async (p: Record<string, string | number | undefined>): Promise<Page<VerificationQueueItem>> => {
  const r = await api.get<{ requests: VerificationQueueItem[]; pagination: Page<VerificationQueueItem>["pagination"] }>("/admin/moderation/verifications", { params: clean(p) });
  return { items: r.data.requests, pagination: r.data.pagination };
};
export const decideVerification = (id: string, status: "approved" | "rejected", note?: string) => api.patch(`/admin/moderation/verifications/${id}`, { status, note }).then((r) => r.data);
export const fetchVerificationDocument = (id: string) => api.get<Blob>(`/admin/moderation/verifications/${id}/document`, { responseType: "blob" }).then((r) => r.data);
export const adminReports = async (p: Record<string, string | number | undefined>): Promise<Page<ModerationReport>> => {
  const r = await api.get<{ reports: ModerationReport[]; pagination: Page<ModerationReport>["pagination"] }>("/admin/moderation/reports", { params: clean(p) });
  return { items: r.data.reports, pagination: r.data.pagination };
};
export const reviewModerationReport = (id: string, status: "in_review" | "actioned" | "dismissed", note?: string) => api.patch(`/admin/moderation/reports/${id}`, { status, note }).then((r) => r.data);

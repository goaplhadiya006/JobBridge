import { Schema, Types, model } from "mongoose";

export const REPORT_TARGETS = ["job", "company"] as const;
export const REPORT_REASONS = ["fake_company", "misleading_listing", "payment_request", "personal_data", "duplicate", "other"] as const;
export const REPORT_STATUSES = ["pending", "in_review", "actioned", "dismissed"] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];
export type ReportReason = (typeof REPORT_REASONS)[number];
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export interface IModerationReportHistory { status: ReportStatus; note?: string; actor: Types.ObjectId; changedAt: Date }
export interface IModerationReport {
  reporter: Types.ObjectId; targetType: ReportTarget; target: Types.ObjectId; reason: ReportReason;
  details?: string; dedupeWindow: Date; status: ReportStatus; moderationNote?: string; history: IModerationReportHistory[];
  createdAt: Date; updatedAt: Date;
}

const historySchema = new Schema<IModerationReportHistory>({
  status: { type: String, enum: REPORT_STATUSES, required: true }, note: { type: String, trim: true, maxlength: 1000 },
  actor: { type: Schema.Types.ObjectId, ref: "User", required: true }, changedAt: { type: Date, default: Date.now, required: true },
}, { _id: false });
const schema = new Schema<IModerationReport>({
  reporter: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  targetType: { type: String, enum: REPORT_TARGETS, required: true }, target: { type: Schema.Types.ObjectId, required: true, index: true },
  dedupeWindow: { type: Date, required: true },
  reason: { type: String, enum: REPORT_REASONS, required: true }, details: { type: String, trim: true, maxlength: 1000 },
  status: { type: String, enum: REPORT_STATUSES, default: "pending", index: true },
  moderationNote: { type: String, trim: true, maxlength: 1000 }, history: { type: [historySchema], default: [] },
}, { timestamps: true });
schema.index({ status: 1, createdAt: -1, _id: -1 });
schema.index({ reporter: 1, targetType: 1, target: 1, createdAt: -1 });
schema.index({ reporter: 1, targetType: 1, target: 1, dedupeWindow: 1 }, { unique: true });
schema.set("toJSON", { transform: (_d, ret) => { delete (ret as unknown as Record<string, unknown>).__v; return ret; } });
export const ModerationReport = model<IModerationReport>("ModerationReport", schema);

import { Schema, Types, model } from "mongoose";
import type { UserRole } from "./User";

export const ACTIVITY_ACTIONS = [
  "user_registered", "user_login", "user_logout", "password_changed", "password_reset",
  "company_created", "company_updated", "company_moderated", "company_verification_submitted", "company_verification_decided",
  "moderation_report_submitted", "moderation_report_reviewed",
  "job_created", "job_updated", "job_status_changed", "job_deleted", "job_moderated",
  "application_submitted", "application_status_changed", "application_archived",
  "resume_uploaded", "resume_analyzed",
  "user_blocked", "user_unblocked",
  "skill_created", "skill_updated", "skill_deleted",
  "message_received", "message_updated", "message_deleted",
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

/**
 * Append-only audit trail. The actor's name and role are copied into the entry so it stays readable if the account is deleted later.
 * No IP addresses, passwords, tokens or resume contents are ever written here.
 */
export interface IActivityLog {
  actor?: Types.ObjectId;
  actorName?: string;
  actorRole?: UserRole;
  action: ActivityAction;
  summary: string;
  targetType?: string;
  targetId?: string;
  createdAt: Date;
}

const schema = new Schema<IActivityLog>(
  {
    actor: { type: Schema.Types.ObjectId, ref: "User" },
    actorName: { type: String, maxlength: 80 },
    actorRole: { type: String, enum: ["job_seeker", "recruiter", "admin"] },
    action: { type: String, enum: ACTIVITY_ACTIONS, required: true },
    summary: { type: String, required: true, maxlength: 300 },
    targetType: { type: String, maxlength: 30 },
    targetId: { type: String, maxlength: 40 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
schema.index({ createdAt: -1 });
schema.index({ action: 1, createdAt: -1 });
schema.index({ actor: 1, createdAt: -1 });
schema.set("toJSON", { transform: (_d, ret) => { delete (ret as unknown as Record<string, unknown>).__v; return ret; } });

export const ActivityLog = model<IActivityLog>("ActivityLog", schema);

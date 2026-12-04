import { Schema, Types, model } from "mongoose";

export const NOTIFICATION_TYPES = [
  "application_submitted", "application_status", "new_application", "recommended_job", "application_reminder", "job_alert", "interview_update", "interview_reminder",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface INotification {
  user: Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  isRead: boolean;
  dedupeKey?: string;
  createdAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, maxlength: 150 },
    message: { type: String, required: true, maxlength: 500 },
    link: { type: String, maxlength: 300 },
    isRead: { type: Boolean, default: false },
    dedupeKey: { type: String, unique: true, sparse: true, select: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, isRead: 1 });

notificationSchema.set("toJSON", { transform: (_d, ret) => { delete (ret as unknown as Record<string, unknown>).__v; return ret; } });

export const Notification = model<INotification>("Notification", notificationSchema);

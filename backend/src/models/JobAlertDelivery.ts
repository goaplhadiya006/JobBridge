import { Schema, Types, model } from "mongoose";

export interface IJobAlertDelivery {
  alert: Types.ObjectId;
  job: Types.ObjectId;
  user: Types.ObjectId;
  channel: "in_app" | "email";
  state: "pending" | "sent" | "skipped" | "failed";
  attempts: number;
  nextAttemptAt: Date;
  claimedAt?: Date;
  sentAt?: Date;
  createdAt: Date;
}

const schema = new Schema<IJobAlertDelivery>({
  alert: { type: Schema.Types.ObjectId, ref: "JobAlert", required: true },
  job: { type: Schema.Types.ObjectId, ref: "Job", required: true },
  user: { type: Schema.Types.ObjectId, ref: "User", required: true },
  channel: { type: String, enum: ["in_app", "email"], required: true },
  state: { type: String, enum: ["pending", "sent", "skipped", "failed"], default: "pending" },
  attempts: { type: Number, default: 0 },
  nextAttemptAt: { type: Date, required: true },
  claimedAt: Date,
  sentAt: Date,
}, { timestamps: { createdAt: true, updatedAt: false } });

schema.index({ alert: 1, job: 1, channel: 1 }, { unique: true });
schema.index({ alert: 1, channel: 1, state: 1, nextAttemptAt: 1 });

export const JobAlertDelivery = model<IJobAlertDelivery>("JobAlertDelivery", schema);

import { Schema, Types, model } from "mongoose";
import { EXPERIENCE_LEVELS, WORKPLACE_TYPES } from "./Job";
import { JOB_TYPES } from "./User";

export const ALERT_FREQUENCIES = ["daily", "weekly"] as const;
export type AlertFrequency = (typeof ALERT_FREQUENCIES)[number];
export type AlertStatus = "active" | "paused";

export interface IJobAlert {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  title: string;
  skills: string[];
  location?: string;
  workplaceType: "any" | (typeof WORKPLACE_TYPES)[number];
  experienceLevel?: (typeof EXPERIENCE_LEVELS)[number];
  employmentType?: (typeof JOB_TYPES)[number];
  salary?: { min?: number; max?: number; currency: string; period: "month" | "year" };
  frequency: AlertFrequency;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  emailUnsubscribedAt?: Date;
  status: AlertStatus;
  lastScannedAt: Date;
  lastScannedJobId: Types.ObjectId;
  nextDigestAt: Date;
  dispatchClaimedAt?: Date;
  digestClaimedAt?: Date;
  lastDispatchedAt?: Date;
  digestAttempts: number;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<IJobAlert>({
  user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  title: { type: String, trim: true, maxlength: 100, default: "" },
  skills: { type: [String], default: [] },
  location: { type: String, trim: true, maxlength: 100 },
  workplaceType: { type: String, enum: ["any", ...WORKPLACE_TYPES], default: "any" },
  experienceLevel: { type: String, enum: EXPERIENCE_LEVELS },
  employmentType: { type: String, enum: JOB_TYPES },
  salary: {
    min: { type: Number, min: 0, max: 1e9 }, max: { type: Number, min: 0, max: 1e9 },
    currency: { type: String, uppercase: true, minlength: 3, maxlength: 3 }, period: { type: String, enum: ["month", "year"] },
  },
  frequency: { type: String, enum: ALERT_FREQUENCIES, default: "daily" },
  inAppEnabled: { type: Boolean, default: true },
  emailEnabled: { type: Boolean, default: false },
  emailUnsubscribedAt: Date,
  status: { type: String, enum: ["active", "paused"], default: "active", index: true },
  lastScannedAt: { type: Date, required: true },
  lastScannedJobId: { type: Schema.Types.ObjectId, required: true },
  nextDigestAt: { type: Date, required: true },
  dispatchClaimedAt: Date,
  digestClaimedAt: Date,
  lastDispatchedAt: Date,
  digestAttempts: { type: Number, default: 0, min: 0, max: 5 },
}, { timestamps: true });

schema.index({ status: 1, lastScannedAt: 1 });
schema.index({ status: 1, lastDispatchedAt: 1 });
schema.index({ user: 1, createdAt: -1 });

export const JobAlert = model<IJobAlert>("JobAlert", schema);

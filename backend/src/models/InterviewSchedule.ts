import { Schema, Types, model } from "mongoose";

export const INTERVIEW_TYPES = ["hr", "technical", "behavioral", "other"] as const;
export const INTERVIEW_STATUSES = ["proposed", "confirmed", "cancelled", "completed"] as const;
export interface IInterviewSlot { _id: Types.ObjectId; startAt: Date }
export interface IInterviewAudit { actor: Types.ObjectId; action: "proposed" | "rescheduled" | "confirmed" | "cancelled"; at: Date; note?: string; previousSlot?: Date; selectedSlot?: Date }
export interface IInterviewSchedule {
  application: Types.ObjectId; candidate: Types.ObjectId; recruiter: Types.ObjectId;
  interviewType: typeof INTERVIEW_TYPES[number]; durationMinutes: number; timezone: string;
  meetingInstructions: string; slots: IInterviewSlot[]; selectedSlot?: Date;
  status: typeof INTERVIEW_STATUSES[number]; cancelledAt?: Date; cancelledBy?: Types.ObjectId;
  reminderClaimedAt?: Date; reminderSentAt?: Date; audit: IInterviewAudit[];
  createdAt: Date; updatedAt: Date;
}
const slotSchema = new Schema<IInterviewSlot>({ _id: { type: Schema.Types.ObjectId, auto: true }, startAt: { type: Date, required: true } });
const auditSchema = new Schema<IInterviewAudit>({ actor: { type: Schema.Types.ObjectId, ref: "User", required: true }, action: { type: String, enum: ["proposed", "rescheduled", "confirmed", "cancelled"], required: true }, at: { type: Date, required: true }, note: { type: String, maxlength: 500 }, previousSlot: Date, selectedSlot: Date }, { _id: false });
const interviewScheduleSchema = new Schema<IInterviewSchedule>({
  application: { type: Schema.Types.ObjectId, ref: "Application", required: true, unique: true },
  candidate: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  recruiter: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  interviewType: { type: String, enum: INTERVIEW_TYPES, required: true },
  durationMinutes: { type: Number, required: true, min: 15, max: 240 },
  timezone: { type: String, required: true, maxlength: 80 },
  meetingInstructions: { type: String, trim: true, maxlength: 2000, default: "" },
  slots: { type: [slotSchema], default: [] }, selectedSlot: Date,
  status: { type: String, enum: INTERVIEW_STATUSES, required: true, default: "proposed", index: true },
  cancelledAt: Date, cancelledBy: { type: Schema.Types.ObjectId, ref: "User" },
  reminderClaimedAt: Date, reminderSentAt: Date,
  audit: { type: [auditSchema], default: [] },
}, { timestamps: true, optimisticConcurrency: true });
interviewScheduleSchema.index({ status: 1, selectedSlot: 1 });
export const InterviewSchedule = model<IInterviewSchedule>("InterviewSchedule", interviewScheduleSchema);

/** A unique 15-minute bucket per recruiter makes overlapping bookings conflict-safe across API workers. */
const interviewSlotLockSchema = new Schema({ recruiter: { type: Schema.Types.ObjectId, ref: "User", required: true }, bucket: { type: Date, required: true }, bookingId: { type: String, required: true, index: true }, schedule: { type: Schema.Types.ObjectId, ref: "InterviewSchedule", required: true } }, { timestamps: true });
interviewSlotLockSchema.index({ recruiter: 1, bucket: 1 }, { unique: true });
export const InterviewSlotLock = model("InterviewSlotLock", interviewSlotLockSchema);

import { Schema, Types, model } from "mongoose";

export const APPLICATION_STATUSES = ["applied", "reviewing", "shortlisted", "interview", "selected", "rejected", "withdrawn"] as const;
export const RECRUITER_APPLICATION_STATUSES = ["applied", "reviewing", "shortlisted", "interview", "selected", "rejected"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
export interface IApplicationStatusEvent { status: ApplicationStatus; changedAt: Date; changedBy?: Types.ObjectId; actorType: "candidate" | "recruiter" | "admin" | "system" }
export interface ICandidateTracker { notes: string; followUpAt?: Date; reminderAt?: Date; reminderChannel: "in_app" | "email" | "both"; reminderEnabled: boolean; reminderClaimedAt?: Date; reminderSentAt?: Date }

export interface IMatchDetails {
  verdict: string;
  textSimilarity: number;
  experienceMatch?: string;
  educationMatch?: string;
  components: Record<"text" | "skills" | "experience" | "education" | "preferences", { score?: number; weight: number; effectiveWeight: number; label?: string }>;
  missingSkillDetails: { name: string; category: string; priority: "high" | "medium" }[];
  explanations: string[];
  /** What the score was based on: the resume analysed, or the profile only. */
  basis: { resumeAnalyzed: boolean; notes: string[] };
  modelVersion?: string;
  computedAt: Date;
}

export interface IApplication {
  user: Types.ObjectId;
  job: Types.ObjectId;
  resume?: Types.ObjectId; // set at apply time from the applicant's chosen/primary resume
  coverLetter?: string;
  status: ApplicationStatus;
  statusHistory: IApplicationStatusEvent[];
  candidateTracker: ICandidateTracker;
  recruiterArchivedAt?: Date;
  recruiterArchivedBy?: Types.ObjectId;
  matchScore?: number; // computed by the ML service (Phase 8); left empty when the service was unavailable, never invented
  matchingSkills: string[];
  missingSkills: string[];
  /** Details of the match computed by the ML service when the application was sent (or later re-scored by the recruiter). */
  matchDetails?: IMatchDetails;
  createdAt: Date;
  updatedAt: Date;
}

const componentSchema = new Schema({ score: Number, weight: Number, effectiveWeight: Number, label: String }, { _id: false });
const matchDetailsSchema = new Schema<IMatchDetails>(
  {
    verdict: { type: String, required: true },
    textSimilarity: { type: Number, required: true, min: 0, max: 1 },
    experienceMatch: String,
    educationMatch: String,
    components: { text: componentSchema, skills: componentSchema, experience: componentSchema, education: componentSchema, preferences: componentSchema },
    missingSkillDetails: { type: [{ _id: false, name: String, category: String, priority: { type: String, enum: ["high", "medium"] } }], default: [] },
    explanations: { type: [String], default: [] },
    basis: { resumeAnalyzed: { type: Boolean, default: false }, notes: { type: [String], default: [] } },
    modelVersion: String,
    computedAt: { type: Date, required: true },
  },
  { _id: false }
);
const statusEventSchema = new Schema<IApplicationStatusEvent>({
  status: { type: String, enum: APPLICATION_STATUSES, required: true }, changedAt: { type: Date, required: true, default: Date.now },
  changedBy: { type: Schema.Types.ObjectId, ref: "User" }, actorType: { type: String, enum: ["candidate", "recruiter", "admin", "system"], required: true },
}, { _id: false });
const candidateTrackerSchema = new Schema<ICandidateTracker>({
  notes: { type: String, trim: true, maxlength: 2000, default: "" }, followUpAt: Date, reminderAt: Date,
  reminderChannel: { type: String, enum: ["in_app", "email", "both"], default: "in_app" }, reminderEnabled: { type: Boolean, default: false },
  reminderClaimedAt: Date, reminderSentAt: Date,
}, { _id: false });

const applicationSchema = new Schema<IApplication>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    job: { type: Schema.Types.ObjectId, ref: "Job", required: true, index: true },
    resume: { type: Schema.Types.ObjectId, ref: "Resume" },
    coverLetter: { type: String, trim: true, maxlength: 3000 },
    status: { type: String, enum: APPLICATION_STATUSES, default: "applied", index: true },
    statusHistory: { type: [statusEventSchema], default: [] },
    candidateTracker: { type: candidateTrackerSchema, default: () => ({}) },
    // Removes the application from the recruiter's inbox without deleting the candidate's application or history.
    recruiterArchivedAt: { type: Date, select: false },
    recruiterArchivedBy: { type: Schema.Types.ObjectId, ref: "User", select: false },
    matchScore: { type: Number, min: 0, max: 100 },
    matchingSkills: { type: [String], default: [] },
    missingSkills: { type: [String], default: [] },
    matchDetails: { type: matchDetailsSchema, required: false },
  },
  { timestamps: true }
);

// One application per user per job, enforced by the database (not just a pre-check).
applicationSchema.index({ user: 1, job: 1 }, { unique: true });
applicationSchema.index({ user: 1, createdAt: -1 });
applicationSchema.index({ user: 1, status: 1, createdAt: -1 });
applicationSchema.index({ job: 1, matchScore: -1 }); // recruiter view: best matches first

applicationSchema.set("toJSON", { transform: (_d, ret) => { delete (ret as unknown as Record<string, unknown>).__v; return ret; } });

export const Application = model<IApplication>("Application", applicationSchema);

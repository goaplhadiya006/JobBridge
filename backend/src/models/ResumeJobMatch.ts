import { Schema, Types, model } from "mongoose";
import type { IMatchDetails } from "./Application";

export interface IResumeJobMatch {
  user: Types.ObjectId;
  resume: Types.ObjectId;
  job: Types.ObjectId;
  inputHash: string;
  matchScore: number;
  matchingSkills: string[];
  missingSkills: string[];
  matchDetails: IMatchDetails;
  createdAt: Date;
  updatedAt: Date;
}

const componentSchema = new Schema(
  { score: { type: Number, min: 0, max: 100 }, weight: { type: Number, min: 0 }, effectiveWeight: { type: Number, min: 0 }, label: String },
  { _id: false }
);
const detailsSchema = new Schema<IMatchDetails>(
  {
    verdict: { type: String, required: true, maxlength: 100 },
    textSimilarity: { type: Number, required: true, min: 0, max: 1 },
    experienceMatch: String,
    educationMatch: String,
    components: { text: componentSchema, skills: componentSchema, experience: componentSchema, education: componentSchema, preferences: componentSchema },
    missingSkillDetails: { type: [{ _id: false, name: String, category: String, priority: { type: String, enum: ["high", "medium"] } }], default: [] },
    explanations: { type: [String], default: [] },
    basis: { resumeAnalyzed: { type: Boolean, required: true }, notes: { type: [String], default: [] } },
    modelVersion: String,
    computedAt: { type: Date, required: true },
  },
  { _id: false }
);

const schema = new Schema<IResumeJobMatch>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    resume: { type: Schema.Types.ObjectId, ref: "Resume", required: true },
    job: { type: Schema.Types.ObjectId, ref: "Job", required: true },
    inputHash: { type: String, required: true, select: false },
    matchScore: { type: Number, required: true, min: 0, max: 100 },
    matchingSkills: { type: [String], default: [] },
    missingSkills: { type: [String], default: [] },
    matchDetails: { type: detailsSchema, required: true },
  },
  { timestamps: true }
);

// Each candidate/resume/job tuple has one latest result. The owner field is always part of reads and writes.
schema.index({ user: 1, resume: 1, job: 1 }, { unique: true });
schema.index({ user: 1, updatedAt: -1 });
schema.set("toJSON", { transform: (_doc, ret) => { delete (ret as unknown as Record<string, unknown>).__v; delete (ret as unknown as Record<string, unknown>).inputHash; return ret; } });

export const ResumeJobMatch = model<IResumeJobMatch>("ResumeJobMatch", schema);

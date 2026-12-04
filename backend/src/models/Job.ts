import { Schema, Types, model } from "mongoose";
import { JOB_TYPES, JobType } from "./User";

export const JOB_STATUSES = ["draft", "published", "closed"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const EXPERIENCE_LEVELS = ["fresher", "junior", "mid", "senior"] as const;
export const WORKPLACE_TYPES = ["remote", "hybrid", "onsite"] as const;
export const EDUCATION_LEVELS = ["any", "diploma", "bachelors", "masters", "phd"] as const;
export const JOB_CATEGORIES = [
  "Web Developer", "Python Developer", "Data Analyst", "Data Scientist", "ML Engineer", "Software Developer",
  "UI/UX Designer", "Digital Marketing", "Accountant", "HR", "Other",
] as const;

export interface IJob {
  company: Types.ObjectId;
  postedBy: Types.ObjectId;
  title: string;
  description: string;
  requirements?: string;
  skills: string[];
  category: (typeof JOB_CATEGORIES)[number];
  type: JobType;
  location: string;
  isRemote: boolean;
  workplaceType?: (typeof WORKPLACE_TYPES)[number];
  experienceLevel: (typeof EXPERIENCE_LEVELS)[number];
  minExperienceYears: number;
  educationLevel: (typeof EDUCATION_LEVELS)[number];
  salary?: { min?: number; max?: number; currency: string; period: "month" | "year" };
  openings: number;
  deadline?: Date;
  status: JobStatus;
  isBlocked: boolean; // set by admin moderation
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const jobSchema = new Schema<IJob>(
  {
    company: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    postedBy: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 150 },
    description: { type: String, required: true, trim: true, maxlength: 10000 },
    requirements: { type: String, trim: true, maxlength: 5000 },
    skills: { type: [String], default: [] },
    category: { type: String, enum: JOB_CATEGORIES, default: "Other", index: true },
    type: { type: String, enum: JOB_TYPES, required: true, index: true },
    location: { type: String, required: true, trim: true, maxlength: 100 },
    isRemote: { type: Boolean, default: false },
    workplaceType: { type: String, enum: WORKPLACE_TYPES },
    experienceLevel: { type: String, enum: EXPERIENCE_LEVELS, default: "fresher" },
    minExperienceYears: { type: Number, min: 0, max: 40, default: 0 },
    educationLevel: { type: String, enum: EDUCATION_LEVELS, default: "any" },
    salary: {
      min: { type: Number, min: 0 },
      max: { type: Number, min: 0 },
      currency: { type: String, default: "INR", maxlength: 3 },
      period: { type: String, enum: ["month", "year"], default: "year" },
    },
    openings: { type: Number, min: 1, max: 1000, default: 1 },
    deadline: Date,
    status: { type: String, enum: JOB_STATUSES, default: "draft", index: true },
    isBlocked: { type: Boolean, default: false },
    publishedAt: Date,
  },
  { timestamps: true }
);

jobSchema.index({ status: 1, isBlocked: 1, publishedAt: -1 });
jobSchema.index({ status: 1, publishedAt: 1, _id: 1 });
jobSchema.index({ title: "text", description: "text", skills: "text" });

jobSchema.set("toJSON", { transform: (_d, ret) => { delete (ret as unknown as Record<string, unknown>).__v; return ret; } });

export const Job = model<IJob>("Job", jobSchema);
export type { JobType };

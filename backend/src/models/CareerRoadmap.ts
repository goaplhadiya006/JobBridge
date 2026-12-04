import { Schema, Types, model } from "mongoose";

export type RoadmapStatus = "active" | "paused" | "completed";
export interface RoadmapSkill { name: string; category: string; priority?: "high" | "medium" | "low"; reason?: string; prerequisites: string[] }
export interface RoadmapMilestone {
  _id: Types.ObjectId; week: number; title: string; skill: string; tasks: string[]; prerequisites: string[];
  effortHours: number; status: "pending" | "completed"; completedAt?: Date; notes: string;
}
export interface ICareerRoadmap {
  user: Types.ObjectId;
  target: { kind: "role" | "job"; roleTitle?: string; job?: Types.ObjectId; title: string };
  title: string; status: RoadmapStatus; hoursPerWeek: number;
  source: { summary: string; matchedSkills: string[]; missingSkills: RoadmapSkill[]; modelVersion?: string; generatedAt: Date };
  portfolioActions: string[]; milestones: RoadmapMilestone[];
  createdAt: Date; updatedAt: Date;
}

const targetSchema = new Schema({
  kind: { type: String, enum: ["role", "job"], required: true },
  roleTitle: { type: String, trim: true, maxlength: 120 },
  job: { type: Schema.Types.ObjectId, ref: "Job" },
  title: { type: String, required: true, trim: true, maxlength: 150 },
}, { _id: false });
const missingSkillSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  category: { type: String, required: true, trim: true, maxlength: 80 },
  priority: { type: String, enum: ["high", "medium", "low"] },
  reason: { type: String, trim: true, maxlength: 500 },
  prerequisites: { type: [String], default: [] },
}, { _id: false });
const milestoneSchema = new Schema({
  week: { type: Number, required: true, min: 1, max: 52 },
  title: { type: String, required: true, trim: true, maxlength: 150 },
  skill: { type: String, required: true, trim: true, maxlength: 100 },
  tasks: { type: [String], default: [] },
  prerequisites: { type: [String], default: [] },
  effortHours: { type: Number, required: true, min: 1, max: 40 },
  status: { type: String, enum: ["pending", "completed"], default: "pending" },
  completedAt: Date,
  notes: { type: String, trim: true, maxlength: 1000, default: "" },
});
const schema = new Schema<ICareerRoadmap>({
  user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  target: { type: targetSchema, required: true },
  title: { type: String, required: true, trim: true, maxlength: 150 },
  status: { type: String, enum: ["active", "paused", "completed"], default: "active", required: true },
  hoursPerWeek: { type: Number, required: true, min: 1, max: 40, default: 5 },
  source: {
    summary: { type: String, required: true, trim: true, maxlength: 1200 },
    matchedSkills: { type: [String], default: [] }, missingSkills: { type: [missingSkillSchema], default: [] },
    modelVersion: String, generatedAt: { type: Date, required: true },
  },
  portfolioActions: { type: [String], default: [] },
  milestones: { type: [milestoneSchema], default: [], validate: (items: unknown[]) => items.length <= 52 },
}, { timestamps: true });
schema.index({ user: 1, createdAt: -1 });
schema.set("toJSON", { transform: (_d, ret) => { delete (ret as unknown as Record<string, unknown>).__v; return ret; } });

export const CareerRoadmap = model<ICareerRoadmap>("CareerRoadmap", schema);

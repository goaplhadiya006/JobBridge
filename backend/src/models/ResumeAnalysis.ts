import { Schema, Types, model } from "mongoose";

/** One analysis per resume (re-analysing replaces it). Holds structured results only; the resume's raw text is never stored. */
export interface IResumeAnalysis {
  user: Types.ObjectId;
  resume: Types.ObjectId;
  analyzerVersion: string;
  overallScore: number;
  breakdown: { skills: number; experience: number; education: number; projects: number; keywords: number; formatting: number };
  strengths: string[];
  weaknesses: string[];
  suggestions: string[];
  skills: { name: string; category: string; mentions: number }[];
  contact: { name?: string; email?: string; phone?: string; linkedin?: string; github?: string };
  education: { highestLevel?: string; entries: { degree: string; level: string; field?: string; institution?: string; year?: number }[] };
  experience: { totalYears: number; hasSection: boolean; entries: { text: string; start: string; end: string; months: number }[] };
  projects: { title: string; words: number; technologies: string[]; hasMetric: boolean }[];
  certifications: string[];
  /** Predicted resume category from the trained classifier. Absent when the model wasn't available at analysis time. */
  category?: { predicted: string; confidence: number; lowConfidence: boolean; top: { label: string; probability: number }[]; evidence: string[]; modelVersion?: string };
  keywords: { actionVerbs: string[]; metricsCount: number };
  sectionsFound: string[];
  stats: { pageCount: number; wordCount: number; bulletCount: number };
  analyzedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const categorySchema = new Schema(
  {
    predicted: { type: String, required: true },
    confidence: { type: Number, required: true, min: 0, max: 1 },
    lowConfidence: { type: Boolean, default: false },
    top: { type: [{ _id: false, label: String, probability: Number }], default: [] },
    evidence: { type: [String], default: [] },
    modelVersion: String,
  },
  { _id: false }
);

const score = { type: Number, required: true, min: 0, max: 100 };

const schema = new Schema<IResumeAnalysis>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    resume: { type: Schema.Types.ObjectId, ref: "Resume", required: true },
    analyzerVersion: { type: String, required: true },
    overallScore: score,
    breakdown: { skills: score, experience: score, education: score, projects: score, keywords: score, formatting: score },
    strengths: { type: [String], default: [] },
    weaknesses: { type: [String], default: [] },
    suggestions: { type: [String], default: [] },
    skills: { type: [{ _id: false, name: { type: String, required: true }, category: String, mentions: Number }], default: [] },
    contact: { name: String, email: String, phone: String, linkedin: String, github: String },
    education: {
      highestLevel: String,
      entries: { type: [{ _id: false, degree: String, level: String, field: String, institution: String, year: Number }], default: [] },
    },
    experience: {
      totalYears: { type: Number, default: 0 },
      hasSection: { type: Boolean, default: false },
      entries: { type: [{ _id: false, text: String, start: String, end: String, months: Number }], default: [] },
    },
    projects: { type: [{ _id: false, title: String, words: Number, technologies: [String], hasMetric: Boolean }], default: [] },
    certifications: { type: [String], default: [] },
    category: { type: categorySchema, required: false },
    keywords: { actionVerbs: { type: [String], default: [] }, metricsCount: { type: Number, default: 0 } },
    sectionsFound: { type: [String], default: [] },
    stats: { pageCount: Number, wordCount: Number, bulletCount: Number },
    analyzedAt: { type: Date, required: true },
  },
  { timestamps: true }
);

schema.index({ resume: 1 }, { unique: true });
schema.index({ user: 1, analyzedAt: -1 });
schema.index({ "skills.name": 1 }); // admin analytics: most common skills
schema.index({ overallScore: 1 });
schema.index({ "category.predicted": 1 }); // admin analytics: most common resume categories

schema.set("toJSON", { transform: (_d, ret) => { delete (ret as unknown as Record<string, unknown>).__v; return ret; } });

export const ResumeAnalysis = model<IResumeAnalysis>("ResumeAnalysis", schema);

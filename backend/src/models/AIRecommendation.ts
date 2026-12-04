import { Schema, Types, model } from "mongoose";

/** The latest recommendation list generated for a user (one document per user, replaced on every refresh). Used as a fallback when the ML service is down and for admin analytics. */
export interface IAIRecommendation {
  user: Types.ObjectId;
  resume?: Types.ObjectId;
  items: { job: Types.ObjectId; matchScore: number; verdict: string; matchingSkills: string[]; missingSkills: string[] }[];
  modelVersion?: string;
  generatedAt: Date;
}

const schema = new Schema<IAIRecommendation>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    resume: { type: Schema.Types.ObjectId, ref: "Resume" },
    items: {
      type: [{
        _id: false,
        job: { type: Schema.Types.ObjectId, ref: "Job", required: true },
        matchScore: { type: Number, required: true, min: 0, max: 100 },
        verdict: String,
        matchingSkills: { type: [String], default: [] },
        missingSkills: { type: [String], default: [] },
      }],
      default: [],
    },
    modelVersion: String,
    generatedAt: { type: Date, required: true },
  },
  { timestamps: true }
);
schema.index({ user: 1 }, { unique: true });
schema.index({ "items.job": 1 }); // admin analytics: most recommended jobs
schema.set("toJSON", { transform: (_d, ret) => { delete (ret as unknown as Record<string, unknown>).__v; return ret; } });

export const AIRecommendation = model<IAIRecommendation>("AIRecommendation", schema);

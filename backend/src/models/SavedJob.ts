import { Schema, Types, model } from "mongoose";

export interface ISavedJob { user: Types.ObjectId; job: Types.ObjectId; createdAt: Date }

const savedJobSchema = new Schema<ISavedJob>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    job: { type: Schema.Types.ObjectId, ref: "Job", required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
savedJobSchema.index({ user: 1, job: 1 }, { unique: true });
savedJobSchema.index({ user: 1, createdAt: -1 });

export const SavedJob = model<ISavedJob>("SavedJob", savedJobSchema);

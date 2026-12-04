import { Schema, Types, model } from "mongoose";

/**
 * The portal's skill catalogue, managed by admins (Phase 11).
 * It is separate from the ML service's own skill database (ml/datasets/skills.json): the catalogue is used for admin analytics
 * (is a skill used in jobs and resumes known to the portal?) and can be exported in the ML file format (GET /api/admin/skills/export).
 */
export interface ISkill {
  name: string;
  nameKey: string; // lower-case name, unique, so "node.js" and "Node.js" can't both exist
  category: string;
  aliases: string[];
  isActive: boolean;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<ISkill>(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 60 },
    nameKey: { type: String, required: true, unique: true },
    category: { type: String, required: true, trim: true, maxlength: 60, default: "Other", index: true },
    aliases: { type: [String], default: [] },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);
schema.index({ aliases: 1 });
schema.set("toJSON", { transform: (_d, ret) => { const r = ret as unknown as Record<string, unknown>; delete r.__v; delete r.nameKey; return r; } });

export const skillKey = (name: string) => name.trim().toLowerCase();
export const Skill = model<ISkill>("Skill", schema);

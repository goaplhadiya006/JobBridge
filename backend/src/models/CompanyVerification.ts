import { Schema, Types, model } from "mongoose";

export const VERIFICATION_STATUSES = ["pending", "approved", "rejected"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export interface ICompanyVerificationHistory {
  status: VerificationStatus;
  note?: string;
  actor: Types.ObjectId;
  actorRole: "recruiter" | "admin";
  changedAt: Date;
}

export interface ICompanyVerification {
  company: Types.ObjectId;
  submittedBy: Types.ObjectId;
  status: VerificationStatus;
  documentKey: string;
  documentName: string;
  requestNote?: string;
  decisionNote?: string;
  decidedBy?: Types.ObjectId;
  decidedAt?: Date;
  history: ICompanyVerificationHistory[];
  createdAt: Date;
  updatedAt: Date;
}

const historySchema = new Schema<ICompanyVerificationHistory>({
  status: { type: String, enum: VERIFICATION_STATUSES, required: true },
  note: { type: String, trim: true, maxlength: 1000 },
  actor: { type: Schema.Types.ObjectId, ref: "User", required: true },
  actorRole: { type: String, enum: ["recruiter", "admin"], required: true },
  changedAt: { type: Date, required: true, default: Date.now },
}, { _id: false });

const schema = new Schema<ICompanyVerification>({
  company: { type: Schema.Types.ObjectId, ref: "Company", required: true, unique: true, index: true },
  submittedBy: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  status: { type: String, enum: VERIFICATION_STATUSES, required: true, default: "pending", index: true },
  documentKey: { type: String, required: true, select: false },
  documentName: { type: String, required: true, maxlength: 180 },
  requestNote: { type: String, trim: true, maxlength: 1000 },
  decisionNote: { type: String, trim: true, maxlength: 1000 },
  decidedBy: { type: Schema.Types.ObjectId, ref: "User" },
  decidedAt: Date,
  history: { type: [historySchema], default: [] },
}, { timestamps: true });
schema.index({ status: 1, createdAt: 1, _id: 1 });
schema.set("toJSON", { transform: (_d, ret) => { const value = ret as unknown as Record<string, unknown>; delete value.documentKey; delete value.__v; return value; } });

export const CompanyVerification = model<ICompanyVerification>("CompanyVerification", schema);

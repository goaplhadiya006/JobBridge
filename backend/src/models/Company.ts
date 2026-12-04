import { Schema, Types, model } from "mongoose";

export const COMPANY_SIZES = ["1-10", "11-50", "51-200", "201-1000", "1000+"] as const;

export interface ICompany {
  owner: Types.ObjectId;
  name: string;
  slug: string;
  description?: string;
  website?: string;
  industry?: string;
  size?: (typeof COMPANY_SIZES)[number];
  location?: string;
  logoUrl?: string;
  isVerified: boolean;
  isBlocked: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const companySchema = new Schema<ICompany>(
  {
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true }, // one company per recruiter
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true },
    description: { type: String, trim: true, maxlength: 3000 },
    website: { type: String, trim: true, maxlength: 300 },
    industry: { type: String, trim: true, maxlength: 100 },
    size: { type: String, enum: COMPANY_SIZES },
    location: { type: String, trim: true, maxlength: 100 },
    logoUrl: { type: String, trim: true, maxlength: 500 },
    isVerified: { type: Boolean, default: false },
    isBlocked: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);
companySchema.index({ name: 1 });

companySchema.set("toJSON", { transform: (_d, ret) => { delete (ret as unknown as Record<string, unknown>).__v; return ret; } });

export const Company = model<ICompany>("Company", companySchema);

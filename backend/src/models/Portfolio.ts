import { Schema, model } from "mongoose";

export interface IPortfolioProject {
  id: string; title: string; description: string; role?: string; technologies: string[];
  repositoryUrl?: string; liveDemoUrl?: string; screenshots: string[];
}
export interface IPortfolioCredential { id: string; title: string; issuer?: string; date?: string; description?: string; url?: string }
export interface IPortfolio {
  user: Schema.Types.ObjectId; slug: string; isPublic: boolean; introduction: string;
  projects: IPortfolioProject[]; certifications: IPortfolioCredential[]; achievements: IPortfolioCredential[];
  createdAt: Date; updatedAt: Date;
}

const projectSchema = new Schema<IPortfolioProject>({
  id: { type: String, required: true, maxlength: 64 },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, required: true, trim: true, maxlength: 2500 },
  role: { type: String, trim: true, maxlength: 120 },
  technologies: { type: [{ type: String, trim: true, maxlength: 60 }], default: [], validate: (items: string[]) => items.length <= 20 },
  repositoryUrl: { type: String, trim: true, maxlength: 500 },
  liveDemoUrl: { type: String, trim: true, maxlength: 500 },
  screenshots: { type: [{ type: String, trim: true, maxlength: 500 }], default: [], validate: (items: string[]) => items.length <= 6 },
}, { _id: false });

const credentialSchema = new Schema<IPortfolioCredential>({
  id: { type: String, required: true, maxlength: 64 },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  issuer: { type: String, trim: true, maxlength: 160 },
  date: { type: String, trim: true, maxlength: 40 },
  description: { type: String, trim: true, maxlength: 1000 },
  url: { type: String, trim: true, maxlength: 500 },
}, { _id: false });

const schema = new Schema<IPortfolio>({
  user: { type: Schema.Types.ObjectId, ref: "User", required: true },
  slug: { type: String, required: true, lowercase: true, trim: true, minlength: 3, maxlength: 40, match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ },
  isPublic: { type: Boolean, default: false },
  introduction: { type: String, trim: true, maxlength: 2000, default: "" },
  projects: { type: [projectSchema], default: [], validate: (items: unknown[]) => items.length <= 12 },
  certifications: { type: [credentialSchema], default: [], validate: (items: unknown[]) => items.length <= 20 },
  achievements: { type: [credentialSchema], default: [], validate: (items: unknown[]) => items.length <= 20 },
}, { timestamps: true });

schema.index({ user: 1 }, { unique: true });
schema.index({ slug: 1 }, { unique: true });
schema.set("toJSON", { transform: (_doc, ret) => { delete (ret as unknown as Record<string, unknown>).__v; delete (ret as unknown as Record<string, unknown>).user; return ret; } });

export const Portfolio = model<IPortfolio>("Portfolio", schema);

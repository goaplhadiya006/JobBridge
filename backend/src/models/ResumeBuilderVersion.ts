import { Schema, model, Types } from "mongoose";

export const RESUME_SECTIONS = ["summary", "skills", "experience", "education", "projects", "certifications"] as const;
export type ResumeSection = (typeof RESUME_SECTIONS)[number];

export interface ResumeBuilderContent {
  contact: { fullName: string; email: string; phone: string; location: string; linkedin: string; website: string };
  summary: string;
  skills: string[];
  education: { id: string; institution: string; degree: string; field: string; startDate: string; endDate: string; details: string }[];
  experience: { id: string; company: string; title: string; location: string; startDate: string; endDate: string; bullets: string[] }[];
  projects: { id: string; name: string; technologies: string; link: string; bullets: string[] }[];
  certifications: { id: string; name: string; issuer: string; date: string; link: string }[];
}

const contactSchema = new Schema({
  fullName: { type: String, trim: true, maxlength: 120, default: "" }, email: { type: String, trim: true, maxlength: 254, default: "" },
  phone: { type: String, trim: true, maxlength: 40, default: "" }, location: { type: String, trim: true, maxlength: 120, default: "" },
  linkedin: { type: String, trim: true, maxlength: 300, default: "" }, website: { type: String, trim: true, maxlength: 300, default: "" },
}, { _id: false });
const educationSchema = new Schema({ id: { type: String, required: true }, institution: { type: String, trim: true, maxlength: 160, default: "" }, degree: { type: String, trim: true, maxlength: 120, default: "" }, field: { type: String, trim: true, maxlength: 120, default: "" }, startDate: { type: String, maxlength: 30, default: "" }, endDate: { type: String, maxlength: 30, default: "" }, details: { type: String, trim: true, maxlength: 1200, default: "" } }, { _id: false });
const experienceSchema = new Schema({ id: { type: String, required: true }, company: { type: String, trim: true, maxlength: 160, default: "" }, title: { type: String, trim: true, maxlength: 120, default: "" }, location: { type: String, trim: true, maxlength: 120, default: "" }, startDate: { type: String, maxlength: 30, default: "" }, endDate: { type: String, maxlength: 30, default: "" }, bullets: { type: [{ type: String, trim: true, maxlength: 700 }], default: [] } }, { _id: false });
const projectSchema = new Schema({ id: { type: String, required: true }, name: { type: String, trim: true, maxlength: 160, default: "" }, technologies: { type: String, trim: true, maxlength: 300, default: "" }, link: { type: String, trim: true, maxlength: 300, default: "" }, bullets: { type: [{ type: String, trim: true, maxlength: 700 }], default: [] } }, { _id: false });
const certificationSchema = new Schema({ id: { type: String, required: true }, name: { type: String, trim: true, maxlength: 160, default: "" }, issuer: { type: String, trim: true, maxlength: 160, default: "" }, date: { type: String, maxlength: 30, default: "" }, link: { type: String, trim: true, maxlength: 300, default: "" } }, { _id: false });
const contentSchema = new Schema({
  contact: { type: contactSchema, required: true }, summary: { type: String, trim: true, maxlength: 2400, default: "" },
  skills: { type: [{ type: String, trim: true, maxlength: 80 }], default: [] }, education: { type: [educationSchema], default: [] },
  experience: { type: [experienceSchema], default: [] }, projects: { type: [projectSchema], default: [] }, certifications: { type: [certificationSchema], default: [] },
}, { _id: false });

export interface IResumeBuilderVersion {
  user: Types.ObjectId; name: string; template: "classic" | "minimal" | "modern";
  sectionOrder: ResumeSection[]; content: ResumeBuilderContent; originalContent: ResumeBuilderContent;
  createdAt: Date; updatedAt: Date;
}

const schema = new Schema<IResumeBuilderVersion>({
  user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
  template: { type: String, enum: ["classic", "minimal", "modern"], default: "classic", required: true },
  sectionOrder: { type: [{ type: String, enum: RESUME_SECTIONS }], default: [...RESUME_SECTIONS] },
  content: { type: contentSchema, required: true }, originalContent: { type: contentSchema, required: true },
}, { timestamps: true });
schema.index({ user: 1, name: 1 }, { unique: true });
schema.index({ user: 1, updatedAt: -1 });
schema.set("toJSON", { transform: (_doc, ret) => { delete (ret as unknown as Record<string, unknown>).__v; return ret; } });

export const ResumeBuilderVersion = model<IResumeBuilderVersion>("ResumeBuilderVersion", schema);

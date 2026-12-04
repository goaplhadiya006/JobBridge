import { z } from "zod";
import { RESUME_SECTIONS } from "../models/ResumeBuilderVersion";

const text = (max: number) => z.string().trim().max(max).default("");
const id = z.string().trim().min(1).max(80);
const bullets = z.array(z.string().trim().min(1).max(700)).max(12);
export const resumeContentSchema = z.object({
  contact: z.object({ fullName: text(120), email: text(254), phone: text(40), location: text(120), linkedin: text(300), website: text(300) }).strict(),
  summary: text(2400), skills: z.array(z.string().trim().min(1).max(80)).max(60),
  education: z.array(z.object({ id, institution: text(160), degree: text(120), field: text(120), startDate: text(30), endDate: text(30), details: text(1200) }).strict()).max(20),
  experience: z.array(z.object({ id, company: text(160), title: text(120), location: text(120), startDate: text(30), endDate: text(30), bullets }).strict()).max(20),
  projects: z.array(z.object({ id, name: text(160), technologies: text(300), link: text(300), bullets }).strict()).max(30),
  certifications: z.array(z.object({ id, name: text(160), issuer: text(160), date: text(30), link: text(300) }).strict()).max(30),
}).strict().superRefine((content, ctx) => {
  if (content.contact.email && !z.string().email().safeParse(content.contact.email).success) ctx.addIssue({ code: "custom", path: ["contact", "email"], message: "Enter a valid email address." });
  for (const key of ["linkedin", "website"] as const) {
    const value = content.contact[key];
    if (value && !/^https:\/\//i.test(value)) ctx.addIssue({ code: "custom", path: ["contact", key], message: "Enter an HTTPS URL." });
  }
});

const sectionOrder = z.array(z.enum(RESUME_SECTIONS)).length(RESUME_SECTIONS.length).refine((items) => new Set(items).size === RESUME_SECTIONS.length, "Each section must appear exactly once.");
const template = z.enum(["classic", "minimal", "modern"]);
export const createResumeBuilderSchema = z.object({ name: z.string().trim().min(1).max(80), content: resumeContentSchema, template: template.default("classic"), sectionOrder: sectionOrder.default([...RESUME_SECTIONS]) }).strict();
export const updateResumeBuilderSchema = createResumeBuilderSchema;
export const improveResumeTextSchema = z.object({ text: z.string().trim().min(10).max(1600), jobDescription: z.string().trim().max(6000).default("") }).strict();

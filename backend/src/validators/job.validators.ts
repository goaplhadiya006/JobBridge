import { z } from "zod";
import { JOB_TYPES } from "../models/User";
import { EDUCATION_LEVELS, EXPERIENCE_LEVELS, JOB_CATEGORIES, JOB_STATUSES, WORKPLACE_TYPES } from "../models/Job";
import { COMPANY_SIZES } from "../models/Company";

const text = (max: number) => z.string().trim().max(max);
const optionalUrl = z.string().trim().max(300).refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "Enter a valid http(s) URL");

export const companySchema = z.object({
  name: z.string().trim().min(2, "Enter the company name").max(120),
  description: text(3000).optional(),
  website: optionalUrl.optional(),
  industry: text(100).optional(),
  size: z.enum(COMPANY_SIZES).optional(),
  location: text(100).optional(),
  logoUrl: optionalUrl.optional(),
});

const salary = z.object({
  min: z.number().min(0).max(1e9).optional(),
  max: z.number().min(0).max(1e9).optional(),
  currency: z.string().trim().length(3).toUpperCase().default("INR"),
  period: z.enum(["month", "year"]).default("year"),
}).refine((s) => s.min === undefined || s.max === undefined || s.max >= s.min, { path: ["max"], message: "Maximum must be at least the minimum" });

const jobBase = z.object({
  title: z.string().trim().min(3, "Enter a job title").max(150),
  description: z.string().trim().min(30, "Describe the role in at least 30 characters").max(10000),
  requirements: text(5000).optional(),
  skills: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
  category: z.enum(JOB_CATEGORIES).default("Other"),
  type: z.enum(JOB_TYPES),
  location: z.string().trim().min(2, "Enter a location").max(100),
  isRemote: z.boolean().default(false),
  workplaceType: z.enum(WORKPLACE_TYPES).optional(),
  experienceLevel: z.enum(EXPERIENCE_LEVELS).default("fresher"),
  minExperienceYears: z.number().int().min(0).max(40).default(0),
  educationLevel: z.enum(EDUCATION_LEVELS).default("any"),
  salary: salary.optional(),
  openings: z.number().int().min(1).max(1000).default(1),
  deadline: z.coerce.date().optional(),
  status: z.enum(["draft", "published"]).default("draft"),
});

export const createJobSchema = jobBase;
export const updateJobSchema = jobBase.partial();
export const jobStatusSchema = z.object({ status: z.enum(JOB_STATUSES) });

const int = (def: number, max: number) => z.coerce.number().int().min(1).max(max).default(def);
export const jobQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  location: z.string().trim().max(100).optional(),
  type: z.enum(JOB_TYPES).optional(),
  category: z.enum(JOB_CATEGORIES).optional(),
  experienceLevel: z.enum(EXPERIENCE_LEVELS).optional(),
  remote: z.enum(["true", "false"]).optional(),
  skills: z.string().trim().max(300).optional(), // comma separated
  company: z.string().trim().max(60).optional(), // company slug
  sort: z.enum(["newest", "salary"]).default("newest"),
  page: int(1, 10000),
  limit: int(10, 50),
});

export type CompanyInput = z.infer<typeof companySchema>;
export type JobInput = z.infer<typeof createJobSchema>;

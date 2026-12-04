import { z } from "zod";
import { JOB_CATEGORIES } from "./format";

export const JOB_TYPE_OPTIONS = [
  { value: "full_time", label: "Full-time" },
  { value: "part_time", label: "Part-time" },
  { value: "contract", label: "Contract" },
  { value: "internship", label: "Internship" },
] as const;

const email = z.string().trim().min(1, "Enter your email").email("Enter a valid email address").max(254, "Email must be 254 characters or fewer");
// Mirrors the backend password rules; the server remains the source of truth.
export const passwordRule = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(8, "Use 8 characters or fewer")
  .regex(/[A-Za-z]/, "Include a letter")
  .regex(/\d/, "Include a number")
  .regex(/[^A-Za-z0-9]/, "Include a special character");

export const loginSchema = z.object({ email, password: z.string().min(1, "Enter your password").max(8, "Use 8 characters or fewer") });
export const registerSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your full name").max(80),
    email,
    password: passwordRule,
    confirmPassword: z.string(),
    role: z.enum(["job_seeker", "recruiter"]),
    companyName: z.string().trim().max(120, "Keep the company name under 120 characters").optional().or(z.literal("")),
    website: z.string().max(300).optional(),
  })
  .refine((d) => d.password === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords don't match" })
  .refine((d) => d.role !== "recruiter" || Boolean(d.companyName?.trim()), { path: ["companyName"], message: "Enter your company name" });
export const forgotSchema = z.object({ email });
export const resetSchema = z
  .object({ password: passwordRule, confirmPassword: z.string() })
  .refine((d) => d.password === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords don't match" });
export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1, "Enter your current password"), newPassword: passwordRule, confirmPassword: z.string() })
  .refine((d) => d.newPassword === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords don't match" });

const yearStr = z.string().regex(/^((19[5-9]\d|20\d{2}|2100))?$/, "Use a year from 1950 to 2100");
export const profileSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name").max(80),
  phone: z.string().trim().max(20, "Too long").refine((v) => v === "" || /^[+\d][\d\s().-]{6,19}$/.test(v), "Enter a valid phone number"),
  location: z.string().trim().max(100),
  headline: z.string().trim().max(120, "Keep it under 120 characters"),
  bio: z.string().trim().max(1000, "Keep it under 1000 characters"),
  skills: z.string().max(1500),
  preferredJobTypes: z.array(z.enum(["full_time", "part_time", "contract", "internship"])),
  preferredLocations: z.string().max(500),
  education: z.array(z.object({
    institution: z.string().trim().min(1, "Required").max(150, "Keep it under 150 characters"),
    degree: z.string().trim().max(150, "Keep it under 150 characters"),
    fieldOfStudy: z.string().trim().max(150, "Keep it under 150 characters"),
    startYear: yearStr,
    endYear: yearStr,
  })).max(10, "Add up to 10 education entries"),
  experience: z.array(z.object({
    company: z.string().trim().min(1, "Required").max(150, "Keep it under 150 characters"),
    title: z.string().trim().min(1, "Required").max(150, "Keep it under 150 characters"),
    startDate: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Pick a valid start month"),
    endDate: z.string().regex(/^(\d{4}-(0[1-9]|1[0-2]))?$/, "Pick a valid month"),
    description: z.string().trim().max(1500),
  })).max(15, "Add up to 15 experience entries"),
}).superRefine((value, ctx) => {
  const skills = value.skills.split(",").map((skill) => skill.trim()).filter(Boolean);
  if (skills.length > 60) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["skills"], message: "Add up to 60 skills" });
  if (skills.some((skill) => skill.length > 40)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["skills"], message: "Keep each skill under 40 characters" });
  const locations = value.preferredLocations.split(",").map((location) => location.trim()).filter(Boolean);
  if (locations.length > 20) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["preferredLocations"], message: "Add up to 20 locations" });
  if (locations.some((location) => location.length > 100)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["preferredLocations"], message: "Keep each location under 100 characters" });
  value.education.forEach((entry, index) => {
    if (entry.startYear && entry.endYear && Number(entry.endYear) < Number(entry.startYear)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["education", index, "endYear"], message: "End year must be after start year" });
    }
  });
  value.experience.forEach((entry, index) => {
    if (entry.endDate && entry.startDate && entry.endDate < entry.startDate) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["experience", index, "endDate"], message: "End month must be after start month" });
    }
  });
});

export type LoginForm = z.infer<typeof loginSchema>;
export type RegisterForm = z.infer<typeof registerSchema>;
export type ProfileForm = z.infer<typeof profileSchema>;

const optUrl = z.string().trim().max(300).refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "Enter a valid http(s) URL");
export const companyFormSchema = z.object({
  name: z.string().trim().min(2, "Enter the company name").max(120),
  industry: z.string().trim().max(100),
  size: z.enum(["1-10", "11-50", "51-200", "201-1000", "1000+"]).or(z.literal("")),
  location: z.string().trim().max(100),
  website: optUrl,
  logoUrl: optUrl,
  description: z.string().trim().max(3000, "Keep it under 3000 characters"),
});
export type CompanyForm = z.infer<typeof companyFormSchema>;

const numStr = z.string().regex(/^\d*$/, "Digits only");
export const jobFormSchema = z.object({
  title: z.string().trim().min(3, "Enter a job title").max(150),
  type: z.enum(["full_time", "part_time", "contract", "internship"]),
  category: z.enum(JOB_CATEGORIES),
  location: z.string().trim().min(2, "Enter a location").max(100),
  workplaceType: z.enum(["remote", "hybrid", "onsite"]),
  description: z.string().trim().min(30, "Describe the role in at least 30 characters").max(10000),
  requirements: z.string().trim().max(5000),
  experienceLevel: z.enum(["fresher", "junior", "mid", "senior"]),
  minExperienceYears: z.string().regex(/^\d{1,2}$/, "Enter a whole number").refine((v) => Number(v) <= 40, "Maximum is 40 years"),
  educationLevel: z.enum(["any", "diploma", "bachelors", "masters", "phd"]),
  salaryMin: numStr.refine((v) => !v || Number(v) <= 1_000_000_000, "Maximum is INR 1,000,000,000"),
  salaryMax: numStr.refine((v) => !v || Number(v) <= 1_000_000_000, "Maximum is INR 1,000,000,000"),
  salaryPeriod: z.enum(["month", "year"]),
  openings: z.string().regex(/^([1-9]\d{0,2}|1000)$/, "Enter a number from 1 to 1000"),
  deadline: z.string().refine((v) => !v || !Number.isNaN(Date.parse(v)), "Choose a valid date"),
  skills: z.string().max(1000)
    .refine((v) => v.split(",").map((s) => s.trim()).filter(Boolean).length <= 30, "Add up to 30 skills")
    .refine((v) => v.split(",").map((s) => s.trim()).filter(Boolean).every((s) => s.length <= 40), "Keep each skill under 40 characters"),
}).refine((d) => !d.salaryMin || !d.salaryMax || Number(d.salaryMax) >= Number(d.salaryMin), { path: ["salaryMax"], message: "Maximum must be at least the minimum" });
export type JobForm = z.infer<typeof jobFormSchema>;

import { z } from "zod";
import { JOB_TYPES } from "../models/User";

const email = z.string().trim().toLowerCase().email("Enter a valid email address").max(254);
// bcrypt only uses the first 72 UTF-8 bytes, so reject longer encoded passwords.
const password = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(8, "Password must be 8 characters or fewer")
  .regex(/[A-Za-z]/, "Password must include a letter")
  .regex(/\d/, "Password must include a number")
  .regex(/[^A-Za-z0-9]/, "Password must include a special character")
  .refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Password is too long when encoded");

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name").max(80),
  email,
  password,
  role: z.enum(["job_seeker", "recruiter"]).default("job_seeker"), // admins are never self-registered
  phone: z.string().trim().max(20).optional(),
  companyName: z.string().trim().max(120).optional(),
  companyWebsite: z.string().trim().max(300).optional().or(z.literal("")).refine((value) => !value || /^https?:\/\/\S+$/i.test(value), "Enter a valid company website URL"),
  website: z.string().max(300).optional(), // honeypot: silently discard bot submissions
}).superRefine((value, ctx) => {
  if (value.role === "recruiter" && !value.companyName?.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["companyName"], message: "Enter your company name" });
  }
});
export const loginSchema = z.object({ email, password: z.string().min(1, "Enter your password").max(8, "Password must be 8 characters or fewer") });
export const forgotPasswordSchema = z.object({ email });
export const verifyEmailSchema = z.object({ token: z.string().min(40).max(128).regex(/^[A-Za-z0-9_-]+$/, "Verification link is invalid") });
export const resendVerificationSchema = z.object({ email });
export const resetPasswordSchema = z.object({ token: z.string().min(32).max(128), password });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(72), newPassword: password });

const year = z.number().int().min(1950).max(2100).optional();
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM");
const text = (max: number) => z.string().trim().max(max);

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  phone: text(20).optional(),
  location: text(100).optional(),
  headline: text(120).optional(),
  bio: text(1000).optional(),
  skills: z.array(z.string().trim().min(1).max(40)).max(60).optional(),
  education: z.array(z.object({
    institution: z.string().trim().min(1).max(150),
    degree: text(150).optional(),
    fieldOfStudy: text(150).optional(),
    startYear: year,
    endYear: year,
  })).max(10).optional(),
  experience: z.array(z.object({
    company: z.string().trim().min(1).max(150),
    title: z.string().trim().min(1).max(150),
    startDate: month,
    endDate: month.optional(),
    description: text(1500).optional(),
  })).max(15).optional(),
  preferences: z.object({
    jobTypes: z.array(z.enum(JOB_TYPES)).optional(),
    locations: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
  }).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type ProfileInput = z.infer<typeof updateProfileSchema>;

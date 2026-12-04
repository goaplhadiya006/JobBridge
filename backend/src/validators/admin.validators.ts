import { z } from "zod";
import { ROLES } from "../models/User";
import { APPLICATION_STATUSES } from "../models/Application";
import { JOB_CATEGORIES, JOB_STATUSES } from "../models/Job";
import { MESSAGE_STATUSES } from "../models/ContactMessage";
import { ACTIVITY_ACTIONS } from "../models/ActivityLog";
import { REPORT_STATUSES, REPORT_TARGETS } from "../models/ModerationReport";

const int = (def: number, max: number) => z.coerce.number().int().min(1).max(max).default(def);
const search = z.string().trim().max(100).optional();
const bool = z.enum(["true", "false"]).optional();
const paging = { page: int(1, 100000), limit: int(20, 100) };

export const adminUsersQuery = z.object({ q: search, role: z.enum(ROLES).optional(), blocked: bool, sort: z.enum(["newest", "oldest", "name"]).default("newest"), ...paging });
export const adminCompaniesQuery = z.object({ q: search, blocked: bool, verified: bool, sort: z.enum(["newest", "oldest", "name"]).default("newest"), ...paging });
export const adminJobsQuery = z.object({
  q: search, status: z.enum(JOB_STATUSES).optional(), blocked: bool, category: z.enum(JOB_CATEGORIES).optional(),
  type: z.enum(["full_time", "part_time", "contract"]).optional(), ...paging,
});
export const adminApplicationsQuery = z.object({
  q: search, status: z.enum(APPLICATION_STATUSES).optional(), jobId: z.string().trim().max(40).optional(),
  scored: bool, sort: z.enum(["newest", "match"]).default("newest"), ...paging,
});
export const adminMessagesQuery = z.object({ status: z.enum(MESSAGE_STATUSES).optional(), ...paging });
export const adminActivityQuery = z.object({ action: z.enum(ACTIVITY_ACTIONS).optional(), actor: z.string().trim().max(40).optional(), q: search, ...paging });
export const adminSkillsQuery = z.object({ q: search, category: z.string().trim().max(60).optional(), active: bool, ...paging, limit: int(50, 200) });
export const analyticsQuery = z.object({ days: z.coerce.number().int().min(7).max(180).default(30) });

export const blockSchema = z.object({ blocked: z.boolean() });
export const companyModerationSchema = z
  .object({ isBlocked: z.boolean().optional(), isVerified: z.boolean().optional() })
  .refine((v) => v.isBlocked !== undefined || v.isVerified !== undefined, "Nothing to change");
export const jobModerationSchema = z.object({ isBlocked: z.boolean() });
export const messageUpdateSchema = z.object({ status: z.enum(MESSAGE_STATUSES) });
export const verificationDecisionSchema = z.object({ status: z.enum(["approved", "rejected"]), note: z.string().trim().max(1000).optional() });
export const moderationReportsQuery = z.object({ status: z.enum(REPORT_STATUSES).optional(), targetType: z.enum(REPORT_TARGETS).optional(), ...paging });
export const moderationReportUpdateSchema = z.object({ status: z.enum(["in_review", "actioned", "dismissed"]), note: z.string().trim().max(1000).optional() });

export const verificationRequestSchema = z.object({ note: z.string().trim().max(1000).optional() });
export const moderationReportSchema = z.object({
  targetType: z.enum(REPORT_TARGETS), targetId: z.string().regex(/^[a-f\d]{24}$/i),
  reason: z.enum(["fake_company", "misleading_listing", "payment_request", "personal_data", "duplicate", "other"]),
  details: z.string().trim().max(1000).optional(),
});

const skillName = z.string().trim().min(1, "Enter a skill name").max(60);
const aliasList = z.array(z.string().trim().min(1).max(60)).max(15).default([]);
export const createSkillSchema = z.object({ name: skillName, category: z.string().trim().min(1).max(60).default("Other"), aliases: aliasList, isActive: z.boolean().default(true) });
export const updateSkillSchema = z.object({ name: skillName, category: z.string().trim().min(1).max(60), aliases: aliasList, isActive: z.boolean() }).partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to change");

export const contactSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(200),
  subject: z.string().trim().min(3, "Enter a subject").max(150),
  message: z.string().trim().min(10, "Write at least 10 characters").max(4000),
});
export type ContactInput = z.infer<typeof contactSchema>;

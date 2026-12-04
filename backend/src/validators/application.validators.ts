import { z } from "zod";
import { APPLICATION_STATUSES, RECRUITER_APPLICATION_STATUSES } from "../models/Application";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
const int = (def: number, max: number) => z.coerce.number().int().min(1).max(max).default(def);

export const applySchema = z.object({
  jobId: objectId,
  resumeId: objectId.optional(), // defaults to the applicant's primary resume
  coverLetter: z.string().trim().max(3000, "Keep the cover letter under 3000 characters").optional(),
});
export const applicationStatusSchema = z.object({ status: z.enum(RECRUITER_APPLICATION_STATUSES) });
export const receivedQuerySchema = z.object({
  jobId: objectId.optional(),
  status: z.enum(APPLICATION_STATUSES).optional(),
  sort: z.enum(["recent", "match"]).default("recent"),
  page: int(1, 10000),
  limit: int(20, 50),
});
export const rankingQuerySchema = z.object({
  jobId: objectId,
  status: z.enum(APPLICATION_STATUSES).optional(),
  sort: z.enum(["fit", "recent"]).default("fit"),
  page: int(1, 10000),
  limit: int(10, 20),
});
export const pageQuerySchema = z.object({
  page: int(1, 10000), limit: int(20, 50), status: z.enum(APPLICATION_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
});
export const candidateTrackerSchema = z.object({
  notes: z.string().trim().max(2000).optional(),
  followUpAt: z.union([z.null(), z.coerce.date()]).optional(),
  reminderAt: z.union([z.null(), z.coerce.date()]).optional(),
  reminderChannel: z.enum(["in_app", "email", "both"]).optional(),
  reminderEnabled: z.boolean().optional(),
}).refine((v) => Object.keys(v).length > 0, "Provide at least one tracker field");

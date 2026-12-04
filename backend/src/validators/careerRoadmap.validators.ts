import { z } from "zod";
import { JOB_CATEGORIES } from "../models/Job";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
const roleCategories = JOB_CATEGORIES.filter((category) => category !== "Other") as [string, ...string[]];

export const createCareerRoadmapSchema = z.object({
  target: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("role"), roleTitle: z.enum(roleCategories) }).strict(),
    z.object({ kind: z.literal("job"), jobId: objectId }).strict(),
  ]),
  hoursPerWeek: z.number().int().min(1).max(40).default(5),
}).strict();

export const updateCareerRoadmapSchema = z.object({
  title: z.string().trim().min(2).max(150).optional(),
  hoursPerWeek: z.number().int().min(1).max(40).optional(),
  status: z.enum(["active", "paused"]).optional(),
  milestoneId: objectId.optional(),
  completed: z.boolean().optional(),
  notes: z.string().trim().max(1000).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one update")
  .refine((value) => value.milestoneId || (value.completed === undefined && value.notes === undefined), { message: "A milestone is required to update completion or notes." })
  .refine((value) => value.milestoneId ? (value.completed !== undefined || value.notes !== undefined) : (value.completed === undefined && value.notes === undefined), { message: "Provide completion or notes when editing a milestone." });

export type CreateCareerRoadmapInput = z.infer<typeof createCareerRoadmapSchema>;

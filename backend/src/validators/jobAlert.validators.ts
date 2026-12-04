import { z } from "zod";
import { EXPERIENCE_LEVELS } from "../models/Job";
import { JOB_TYPES } from "../models/User";
import { ALERT_FREQUENCIES } from "../models/JobAlert";

const salary = z.object({
  min: z.number().min(0).max(1e9).optional(), max: z.number().min(0).max(1e9).optional(),
  currency: z.string().trim().length(3).transform((value) => value.toUpperCase()).refine((value) => /^[A-Z]{3}$/.test(value), "Use a 3-letter currency code"),
  period: z.enum(["month", "year"]),
}).refine((value) => value.min !== undefined || value.max !== undefined, "Enter at least one salary bound")
  .refine((value) => value.min === undefined || value.max === undefined || value.max >= value.min, { path: ["max"], message: "Maximum salary must be at least the minimum" });

const fields = {
  title: z.string().trim().max(100).default(""),
  skills: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  location: z.string().trim().max(100).optional(),
  workplaceType: z.enum(["any", "remote", "hybrid", "onsite"]).default("any"),
  experienceLevel: z.enum(EXPERIENCE_LEVELS).optional(),
  employmentType: z.enum(JOB_TYPES).optional(),
  salary: salary.nullable().optional(),
  frequency: z.enum(ALERT_FREQUENCIES).default("daily"),
  inAppEnabled: z.boolean().default(true), emailEnabled: z.boolean().default(false),
  status: z.enum(["active", "paused"]).default("active"),
};

export const createJobAlertSchema = z.object(fields).superRefine((value, ctx) => {
  if (!value.title && !value.skills.length && !value.location && value.workplaceType === "any" && !value.experienceLevel && !value.employmentType && !value.salary) {
    ctx.addIssue({ code: "custom", path: ["title"], message: "Add at least one filter so this alert is targeted." });
  }
  if (!value.inAppEnabled && !value.emailEnabled) ctx.addIssue({ code: "custom", path: ["inAppEnabled"], message: "Choose at least one delivery channel." });
});

export const updateJobAlertSchema = z.object({
  title: fields.title.optional(), skills: fields.skills.optional(), location: fields.location.nullable().optional(),
  workplaceType: fields.workplaceType.optional(), experienceLevel: fields.experienceLevel.nullable().optional(),
  employmentType: fields.employmentType.nullable().optional(), salary: salary.nullable().optional(),
  frequency: fields.frequency.optional(), inAppEnabled: z.boolean().optional(), emailEnabled: z.boolean().optional(), status: fields.status.optional(),
}).superRefine((value, ctx) => {
  if (value.inAppEnabled === false && value.emailEnabled === false) ctx.addIssue({ code: "custom", path: ["inAppEnabled"], message: "Choose at least one delivery channel." });
});

export const unsubscribeSchema = z.object({ token: z.string().min(20).max(256) });

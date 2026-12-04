import { z } from "zod";
import { INTERVIEW_TYPES } from "../models/InterviewSchedule";

const slotDates = z.array(z.coerce.date()).min(1).max(10);
export const proposeInterviewSchema = z.object({
  interviewType: z.enum(INTERVIEW_TYPES),
  durationMinutes: z.number().int().min(15).max(240).multipleOf(15),
  timezone: z.string().trim().min(1).max(80),
  meetingInstructions: z.string().trim().max(2000).default(""),
  slots: slotDates,
  note: z.string().trim().max(500).optional(),
}).superRefine((value, ctx) => {
  try { new Intl.DateTimeFormat("en", { timeZone: value.timezone }); }
  catch { ctx.addIssue({ code: "custom", path: ["timezone"], message: "Use a valid IANA timezone." }); }
  const now = Date.now();
  const unique = new Set<number>();
  for (const [i, slot] of value.slots.entries()) {
    if (slot.getTime() <= now) ctx.addIssue({ code: "custom", path: ["slots", i], message: "Interview slots must be in the future." });
    if (slot.getUTCSeconds() || slot.getUTCMilliseconds() || slot.getTime() % (15 * 60_000)) ctx.addIssue({ code: "custom", path: ["slots", i], message: "Start times must align to a 15-minute boundary." });
    if (unique.has(slot.getTime())) ctx.addIssue({ code: "custom", path: ["slots", i], message: "Interview slots must be unique." });
    unique.add(slot.getTime());
  }
});
export const acceptInterviewSchema = z.object({ slotId: z.string().regex(/^[a-f\d]{24}$/i) });
export const cancelInterviewSchema = z.object({ reason: z.string().trim().max(500).optional() });

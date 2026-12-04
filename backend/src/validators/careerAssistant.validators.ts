import { z } from "zod";

export const careerGuidanceSchema = z.object({
  focus: z.enum(["career", "resume", "interview", "roadmap"]),
  goal: z.string().trim().min(5).max(600),
  targetRole: z.string().trim().max(120).optional(),
  skills: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
}).strict();

export type CareerGuidanceRequest = z.infer<typeof careerGuidanceSchema>;

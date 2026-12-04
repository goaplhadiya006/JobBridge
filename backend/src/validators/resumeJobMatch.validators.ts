import { z } from "zod";

const resumeId = z.string().regex(/^[\da-f]{24}$/i, "Choose a valid resume.");

export const resumeJobMatchBodySchema = z.object({ resumeId }).strict();
export const resumeJobMatchQuerySchema = z.object({ resumeId: resumeId.optional() }).strict();

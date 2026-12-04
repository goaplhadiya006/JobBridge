import { z } from "zod";
import { isIP } from "node:net";

const safeHttpsUrl = z.string().trim().url().max(500).refine((value) => {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || url.username || url.password) return false;
    if (isIP(host.replace(/^\[|\]$/g, ""))) return false;
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return false;
    return true;
  } catch { return false; }
}, "Use a public HTTPS URL.");
const optionalUrl = safeHttpsUrl.optional().or(z.literal(""));
const id = z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);
const textList = (maxItems: number, maxLength: number) => z.array(z.string().trim().min(1).max(maxLength)).max(maxItems);

const project = z.object({
  id, title: z.string().trim().min(1).max(120), description: z.string().trim().min(1).max(2500), role: z.string().trim().max(120).optional().default(""),
  technologies: textList(20, 60).default([]), repositoryUrl: optionalUrl, liveDemoUrl: optionalUrl,
  screenshots: z.array(safeHttpsUrl).max(6).default([]),
}).strict();
const credential = z.object({
  id, title: z.string().trim().min(1).max(160), issuer: z.string().trim().max(160).optional().default(""),
  date: z.string().trim().max(40).optional().default(""), description: z.string().trim().max(1000).optional().default(""), url: optionalUrl,
}).strict();

export const savePortfolioSchema = z.object({
  slug: z.string().trim().toLowerCase().min(3).max(40).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers, and single hyphens.").refine((value) => value !== "me", "This portfolio URL is reserved."),
  isPublic: z.boolean(), introduction: z.string().trim().max(2000).default(""),
  projects: z.array(project).max(12).default([]), certifications: z.array(credential).max(20).default([]), achievements: z.array(credential).max(20).default([]),
}).strict();
export type SavePortfolioInput = z.infer<typeof savePortfolioSchema>;

import type { MatchComponentName } from "@/types";

export const scoreText = (n: number) =>
  n >= 70
    ? "text-bridge-dark dark:text-teal-300"
    : n >= 50
      ? "text-amber-700 dark:text-amber-400"
      : n >= 30
        ? "text-ink dark:text-slate-300"
        : "text-red-700 dark:text-red-400";

export const scoreBar = (n: number) =>
  n >= 70
    ? "bg-bridge"
    : n >= 50
      ? "bg-signal"
      : n >= 30
        ? "bg-ink-soft dark:bg-slate-500"
        : "bg-red-600 dark:bg-red-500";

export const scoreStroke = (n: number) =>
  n >= 70
    ? "stroke-bridge"
    : n >= 50
      ? "stroke-signal"
      : n >= 30
        ? "stroke-ink-soft dark:stroke-slate-500"
        : "stroke-red-600 dark:stroke-red-500";

export const COMPONENT_LABELS: Record<MatchComponentName, string> = {
  text: "Resume-to-job text similarity",
  skills: "Skills",
  experience: "Experience",
  education: "Education",
  preferences: "Location and job type",
};
export const COMPONENT_ORDER: MatchComponentName[] = ["skills", "text", "experience", "education", "preferences"];

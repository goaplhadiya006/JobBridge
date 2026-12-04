import type { Job } from "@/types";

export const JOB_CATEGORIES = [
  "Web Developer", "Python Developer", "Data Analyst", "Data Scientist", "ML Engineer", "Software Developer",
  "UI/UX Designer", "Digital Marketing", "Accountant", "HR", "Other",
] as const;
export const EXPERIENCE_LEVELS = [
  { value: "fresher", label: "Fresher" }, { value: "junior", label: "Junior (1-3 yrs)" },
  { value: "mid", label: "Mid (3-6 yrs)" }, { value: "senior", label: "Senior (6+ yrs)" },
] as const;
export const EDUCATION_LEVELS = [
  { value: "any", label: "Any" }, { value: "diploma", label: "Diploma" }, { value: "bachelors", label: "Bachelor's" },
  { value: "masters", label: "Master's" }, { value: "phd", label: "PhD" },
] as const;
export const COMPANY_SIZES = ["1-10", "11-50", "51-200", "201-1000", "1000+"] as const;

export const typeLabel = (t: Job["type"]) => ({ full_time: "Full-time", part_time: "Part-time", contract: "Contract", internship: "Internship" })[t];

export function formatSalary(s: Job["salary"], isInternship = false): string | null {
  if (!s || (s.min === undefined && s.max === undefined)) return null;
  const fmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: s.currency || "INR", maximumFractionDigits: 0 });
  const per = s.period === "month" ? "/month" : "/year";
  const range = s.min !== undefined && s.max !== undefined && s.min !== s.max ? `${fmt.format(s.min)} - ${fmt.format(s.max)}` : fmt.format((s.max ?? s.min)!);
  return `${isInternship ? "Stipend " : ""}${range} ${per}`;
}

export function timeAgo(iso?: string): string {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export const splitSkills = (s: string) => {
  const seen = new Set<string>();
  return s.split(",").map((x) => x.trim()).filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()));
};

import type { ApplicationStatus } from "@/types";
export const APPLICATION_STATUS_OPTIONS: { value: ApplicationStatus; label: string; className: string }[] = [
  { value: "applied", label: "Applied", className: "bg-paper text-ink-soft dark:bg-slate-800 dark:text-slate-300" },
  { value: "reviewing", label: "Under review", className: "bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300" },
  { value: "shortlisted", label: "Shortlisted", className: "bg-bridge-tint text-bridge-dark dark:bg-teal-950/60 dark:text-teal-300" },
  { value: "interview", label: "Interview", className: "bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300" },
  { value: "selected", label: "Offer / selected", className: "bg-green-50 text-green-800 dark:bg-green-950/60 dark:text-green-300" },
  { value: "rejected", label: "Rejected", className: "bg-red-50 text-red-800 dark:bg-red-950/60 dark:text-red-300" },
  { value: "withdrawn", label: "Withdrawn", className: "bg-gray-100 text-gray-700 dark:bg-slate-800 dark:text-slate-400" },
];
export const statusInfo = (s: ApplicationStatus) => APPLICATION_STATUS_OPTIONS.find((o) => o.value === s) ?? APPLICATION_STATUS_OPTIONS[0];
export const RECRUITER_APPLICATION_STATUS_OPTIONS = APPLICATION_STATUS_OPTIONS.filter((o) => o.value !== "withdrawn");

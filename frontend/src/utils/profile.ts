import type { User } from "@/types";
import type { ProfileForm } from "./validation";

const splitList = (s: string) => {
  const seen = new Set<string>();
  return s.split(",").map((x) => x.trim()).filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()));
};
const opt = (s: string) => (s === "" ? undefined : s);

export function userToForm(u: User): ProfileForm {
  return {
    name: u.name,
    phone: u.phone ?? "",
    location: u.location ?? "",
    headline: u.headline ?? "",
    bio: u.bio ?? "",
    skills: u.skills.join(", "),
    preferredJobTypes: u.preferences?.jobTypes ?? [],
    preferredLocations: (u.preferences?.locations ?? []).join(", "),
    education: u.education.map((e) => ({
      institution: e.institution, degree: e.degree ?? "", fieldOfStudy: e.fieldOfStudy ?? "",
      startYear: e.startYear ? String(e.startYear) : "", endYear: e.endYear ? String(e.endYear) : "",
    })),
    experience: u.experience.map((x) => ({
      company: x.company, title: x.title, startDate: x.startDate, endDate: x.endDate ?? "", description: x.description ?? "",
    })),
  };
}

export function formToPayload(f: ProfileForm) {
  return {
    name: f.name, phone: f.phone, location: f.location, headline: f.headline, bio: f.bio,
    skills: splitList(f.skills),
    preferences: { jobTypes: f.preferredJobTypes, locations: splitList(f.preferredLocations) },
    education: f.education.map((e) => ({
      institution: e.institution, degree: opt(e.degree), fieldOfStudy: opt(e.fieldOfStudy),
      startYear: e.startYear ? Number(e.startYear) : undefined, endYear: e.endYear ? Number(e.endYear) : undefined,
    })),
    experience: f.experience.map((x) => ({
      company: x.company, title: x.title, startDate: x.startDate, endDate: opt(x.endDate), description: opt(x.description),
    })),
  };
}

export const roleHome = (role: User["role"]) =>
  role === "admin" ? "/admin/dashboard" : role === "recruiter" ? "/recruiter/dashboard" : "/dashboard";

/** Share of profile sections the user has filled in, computed from real data. */
export function profileCompleteness(u: User) {
  const checks = [
    { label: "Add a headline", done: Boolean(u.headline) },
    { label: "Add your location", done: Boolean(u.location) },
    { label: "List your skills", done: u.skills.length > 0 },
    { label: "Add education", done: u.education.length > 0 },
    { label: "Add experience or projects", done: u.experience.length > 0 },
  ];
  return { checks, percent: Math.round((checks.filter((c) => c.done).length / checks.length) * 100) };
}

/** Only follow a "send me back" path when this role is allowed to open it. */
export function allowedReturnPath(from: string | undefined, role: User["role"]) {
  if (!from || !from.startsWith("/") || from.startsWith("//")) return undefined;
  if (from.startsWith("/admin")) return role === "admin" ? from : undefined;
  if (from.startsWith("/recruiter")) return role === "recruiter" ? from : undefined;
  if (from.startsWith("/dashboard")) return role === "job_seeker" ? from : undefined;
  if (/^\/(login|register|forgot-password|reset-password)/.test(from)) return undefined;
  return from;
}

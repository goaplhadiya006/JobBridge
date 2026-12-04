import { api } from "@/services/api";

export type BuilderSection = "summary" | "skills" | "experience" | "education" | "projects" | "certifications";
export type BuilderTemplate = "classic" | "minimal" | "modern";
export interface BuilderContent {
  contact: { fullName: string; email: string; phone: string; location: string; linkedin: string; website: string };
  summary: string; skills: string[];
  education: { id: string; institution: string; degree: string; field: string; startDate: string; endDate: string; details: string }[];
  experience: { id: string; company: string; title: string; location: string; startDate: string; endDate: string; bullets: string[] }[];
  projects: { id: string; name: string; technologies: string; link: string; bullets: string[] }[];
  certifications: { id: string; name: string; issuer: string; date: string; link: string }[];
}
export interface BuilderVersion { _id: string; name: string; template: BuilderTemplate; sectionOrder: BuilderSection[]; content: BuilderContent; originalContent: BuilderContent; createdAt: string; updatedAt: string }
export interface BuilderInput { name: string; template: BuilderTemplate; sectionOrder: BuilderSection[]; content: BuilderContent }
export const blankBuilderContent = (): BuilderContent => ({
  contact: { fullName: "", email: "", phone: "", location: "", linkedin: "", website: "" }, summary: "", skills: [],
  education: [], experience: [], projects: [], certifications: [],
});
export const listBuilderVersions = async () => (await api.get<{ versions: Omit<BuilderVersion, "content" | "originalContent">[] }>("/resume-builder")).data.versions;
export const getBuilderVersion = async (id: string) => (await api.get<{ version: BuilderVersion }>(`/resume-builder/${id}`)).data.version;
export const createBuilderVersion = async (input: BuilderInput) => (await api.post<{ version: BuilderVersion }>("/resume-builder", input)).data.version;
export const updateBuilderVersion = async (id: string, input: BuilderInput) => (await api.put<{ version: BuilderVersion }>(`/resume-builder/${id}`, input)).data.version;
export const deleteBuilderVersion = async (id: string) => api.delete(`/resume-builder/${id}`);
export const improveBuilderText = async (id: string, text: string, jobDescription: string) => (await api.post<{ suggestion: { rewrite: string; notes: string[] } }>(`/resume-builder/${id}/improve`, { text, jobDescription })).data.suggestion;
export const getBuilderPrintDocument = async (id: string) => (await api.get<string>(`/resume-builder/${id}/print`, { responseType: "text" })).data;

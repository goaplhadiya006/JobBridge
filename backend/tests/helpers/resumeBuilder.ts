import type { ResumeBuilderContent } from "../../src/models/ResumeBuilderVersion";

export const blankContent = (): ResumeBuilderContent => ({
  contact: { fullName: "", email: "", phone: "", location: "", linkedin: "", website: "" },
  summary: "", skills: [], education: [], experience: [], projects: [], certifications: [],
});

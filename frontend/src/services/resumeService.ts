import axios from "axios";
import { api } from "./api";
import type { AnalysisSummary, Resume, ResumeAnalysis } from "@/types";

export const myResumesRequest = () => api.get<{ resumes: Resume[]; limit: number; analysisByResume: Record<string, AnalysisSummary> }>("/resumes/mine").then((r) => r.data);

export const uploadResumeRequest = (file: File, onProgress?: (percent: number) => void) => {
  const form = new FormData();
  form.append("resume", file);
  return api
    .post<{ resume: Resume }>("/resumes", form, {
      timeout: 60000,
      onUploadProgress: (e) => onProgress?.(e.total ? Math.round((e.loaded * 100) / e.total) : 0),
    })
    .then((r) => r.data.resume);
};

/** Runs the AI analysis. The ML service can take a few seconds, so this call gets a longer timeout than the default. */
export const analyzeResumeRequest = (id: string) =>
  api.post<{ analysis: ResumeAnalysis }>(`/resumes/${id}/analyze`, undefined, { timeout: 45000 }).then((r) => r.data.analysis);
export const getAnalysisRequest = (id: string) => api.get<{ analysis: ResumeAnalysis | null }>(`/resumes/${id}/analysis`).then((r) => r.data.analysis);

export const setPrimaryResumeRequest = (id: string) => api.patch<{ resume: Resume }>(`/resumes/${id}/primary`).then((r) => r.data.resume);
export const deleteResumeRequest = (id: string) => api.delete(`/resumes/${id}`);

/**
 * Resume files need the login token, so a plain link can't open them. Fetch the PDF as a blob and show it in a new tab.
 * The tab is opened first, synchronously inside the click, so browsers' popup blockers allow it.
 */
export async function openResumeRequest(id: string): Promise<void> {
  const tab = window.open("about:blank", "_blank");
  try {
    const res = await api.get<Blob>(`/resumes/${id}/file`, { responseType: "blob", timeout: 30000 });
    const url = URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
    if (tab) tab.location.href = url; else window.location.assign(url);
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
  } catch (err) { 
    tab?.close();
    // Error bodies also arrive as blobs when responseType is "blob"; read the JSON message out of it.
    if (axios.isAxiosError(err) && err.response?.data instanceof Blob) {
      let message = "Couldn't open the resume.";
      try { message = (JSON.parse(await err.response.data.text()) as { message?: string }).message ?? message; } catch { /* keep default */ }
      throw new Error(message);
    }
    throw err;
  }
}

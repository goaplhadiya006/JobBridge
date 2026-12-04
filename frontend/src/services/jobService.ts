import { api } from "./api";
import axios from "axios";
import type {
  Company,
  Job,
  JobMatch,
  JobStatus,
  JobViewer,
  MatchBasis,
  Pagination,
} from "@/types";

export type JobSearch = Partial<
  Record<
    | "q"
    | "location"
    | "type"
    | "category"
    | "experienceLevel"
    | "remote"
    | "skills"
    | "company"
    | "sort"
    | "page"
    | "limit",
    string
  >
>;

const clean = (params: Record<string, string | undefined>) =>
  Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== undefined && value !== ""
    )
  );

// Jobs and internships
export const searchJobsRequest = (
  params: JobSearch,
  internships = false
) =>
  api
    .get<{ jobs: Job[]; pagination: Pagination }>(
      internships ? "/internships" : "/jobs",
      { params: clean(params) }
    )
    .then((response) => response.data);

export const getJobRequest = (id: string) =>
  api
    .get<{ job: Job }>(`/jobs/${id}`)
    .then((response) => response.data.job);

export const getJobWithViewerRequest = (id: string) =>
  api
    .get<{ job: Job; viewer?: JobViewer }>(`/jobs/${id}`)
    .then((response) => response.data);

export const myJobsRequest = () =>
  api
    .get<{ jobs: Job[] }>("/jobs/mine")
    .then((response) => response.data.jobs);

export const createJobRequest = (payload: unknown) =>
  api
    .post<{ job: Job }>("/jobs", payload)
    .then((response) => response.data.job);

export const updateJobRequest = (id: string, payload: unknown) =>
  api
    .put<{ job: Job }>(`/jobs/${id}`, payload)
    .then((response) => response.data.job);

export const setJobStatusRequest = (
  id: string,
  status: JobStatus
) =>
  api
    .patch<{ job: Job }>(`/jobs/${id}/status`, { status })
    .then((response) => response.data.job);

export const deleteJobRequest = (id: string) =>
  api.delete(`/jobs/${id}`);

// Companies
export const listCompaniesRequest = (params: {
  q?: string;
  page?: string;
}) =>
  api
    .get<{ companies: Company[]; pagination: Pagination }>(
      "/companies",
      { params: clean(params) }
    )
    .then((response) => response.data);

export const getCompanyRequest = (slug: string) =>
  api
    .get<{ company: Company; jobs: Job[] }>(`/companies/${slug}`)
    .then((response) => response.data);

export const myCompanyRequest = () =>
  api
    .get<{ company: Company | null }>("/companies/mine")
    .then((response) => response.data.company);

export const createCompanyRequest = (payload: unknown) =>
  api
    .post<{ company: Company }>("/companies", payload)
    .then((response) => response.data.company);

export const updateCompanyRequest = (payload: unknown) =>
  api
    .put<{ company: Company }>("/companies/mine", payload)
    .then((response) => response.data.company);

// AI job matching
export type MatchOutcome =
  | {
      kind: "ok";
      match: JobMatch;
      basis: MatchBasis;
    }
  | {
      kind: "needs_data";
      message: string;
    }
  | {
      kind: "unauthorized";
      message: string;
    }
  | {
      kind: "unavailable";
      message: string;
    }
  | {
      kind: "error";
      message: string;
    };

export async function jobMatchRequest(
  jobId: string,
  resumeId?: string
): Promise<MatchOutcome> {
  try {
    const response = await api.get<{
      match: JobMatch;
      basis: MatchBasis;
    }>(`/jobs/${jobId}/match`, {
      params: resumeId ? { resumeId } : undefined,
      timeout: 20000,
    });

    return {
      kind: "ok",
      match: response.data.match,
      basis: response.data.basis,
    };
  } catch (error: unknown) {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      const data = error.response?.data as
        | {
            message?: string;
            details?: { code?: string };
          }
        | undefined;

      const message =
        data?.message ?? "Job matching request failed.";

      // Candidate profile has no usable data
      if (
        status === 400 &&
        data?.details?.code === "NO_CANDIDATE_DATA"
      ) {
        return {
          kind: "needs_data",
          message:
            message || "Add your skills or upload a resume.",
        };
      }

      // Login required or session expired
      if (
        status === 401 ||
        message.toLowerCase().includes("please log in to continue")
      ) {
        return {
          kind: "unauthorized",
          message: "Please log in to continue.",
        };
      }

      // AI/ML service is unavailable
      if (status === 502 || status === 503 || status === 504) {
        return {
          kind: "unavailable",
          message: "AI service temporarily unavailable.",
        };
      }

      return {
        kind: "error",
        message,
      };
    }

    return {
      kind: "error",
      message: "Can't reach the server. Please try again.",
    };
  }
}

export interface SavedResumeJobMatch {
  match: JobMatch;
  basis: MatchBasis;
  stale: boolean;
  computedAt: string;
  updatedAt: string;
}

export const getResumeJobMatchRequest = (jobId: string, resumeId?: string) =>
  api.get<{ result: SavedResumeJobMatch | null }>(`/jobs/${jobId}/resume-match`, {
    params: resumeId ? { resumeId } : undefined,
  }).then((response) => response.data.result);

export const createResumeJobMatchRequest = (jobId: string, resumeId: string) =>
  api.post<{ result: SavedResumeJobMatch }>(`/jobs/${jobId}/resume-match`, { resumeId }, { timeout: 30000 })
    .then((response) => response.data.result);

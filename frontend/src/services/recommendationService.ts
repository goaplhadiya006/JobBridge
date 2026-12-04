import axios from "axios";
import { api } from "./api";
import type { RecommendationList } from "@/types";

export type RecommendationOutcome =
  | { kind: "ok"; data: RecommendationList }
  | { kind: "needs_data"; message: string }
  | { kind: "unavailable"; message: string }
  | { kind: "error"; message: string };

/** Failures are returned instead of thrown so the page can show the right message (and keep working when the AI service is down). */
export async function recommendationsRequest(params: { type?: string; limit?: number }): Promise<RecommendationOutcome> {
  try {
    const r = await api.get<RecommendationList>("/recommendations", { params: { ...(params.type ? { type: params.type } : {}), limit: params.limit ?? 10 }, timeout: 30000 });
    return { kind: "ok", data: r.data };
  } catch (err) {
    if (axios.isAxiosError(err) && err.response) {
      const d = err.response.data as { message?: string; details?: { code?: string } };
      if (err.response.status === 400 && d.details?.code === "NO_CANDIDATE_DATA") return { kind: "needs_data", message: d.message ?? "Add skills or upload a resume." };
      if (err.response.status === 503 || err.response.status === 502) return { kind: "unavailable", message: "AI service temporarily unavailable." };
      return { kind: "error", message: d?.message ?? `Request failed (${err.response.status}).` };
    }
    return { kind: "error", message: "Can't reach the server." };
  }
}

import { useEffect, useState } from "react";
import axios from "axios";
import { api } from "@/services/api";
import type { HealthStatus } from "@/types";

type State =
  | { phase: "loading" }
  | { phase: "ready"; data: HealthStatus }
  | { phase: "unreachable" };

export function useHealth(): State {
  const [state, setState] = useState<State>({ phase: "loading" });
  useEffect(() => {
    let cancelled = false;
    api
      .get<HealthStatus>("/health")
      .then((r) => { if (!cancelled) setState({ phase: "ready", data: r.data }); })
      .catch((e) => {
        if (cancelled) return;
        // A 503 still carries a useful body (database down).
        if (axios.isAxiosError(e) && e.response?.data?.api) setState({ phase: "ready", data: e.response.data });
        else setState({ phase: "unreachable" });
      });
    return () => { cancelled = true; };
  }, []);
  return state;
}

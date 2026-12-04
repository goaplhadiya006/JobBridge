import { DependencyList, useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "@/services/api";

/** Loads one resource on mount (and when deps change) with loading / error / reload handling. Ignores out-of-order responses. */
export function useResource<T>(fetcher: () => Promise<T>, deps: DependencyList) {
  const [data, setData] = useState<T | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const ticket = useRef(0);
  const fetchRef = useRef(fetcher);
  fetchRef.current = fetcher;

  const load = useCallback(async () => {
    const mine = ++ticket.current;
    setState("loading");
    try {
      const r = await fetchRef.current();
      if (mine === ticket.current) { setData(r); setState("ready"); }
    } catch (e) {
      if (mine === ticket.current) { setError(errorMessage(e)); setState("error"); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { load(); }, [load]);
  return { data, state, error, reload: load, setData };
}

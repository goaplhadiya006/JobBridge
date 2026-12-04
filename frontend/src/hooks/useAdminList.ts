import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "@/services/api";
import type { Pagination } from "@/types";

type Result = { items: unknown[]; pagination: Pagination };

/**
 * Loads one page of an admin list and reloads when the filters change.
 * Keeps the previous rows visible while the next page loads (no flash of the skeleton), ignores out-of-order responses.
 */
export function useAdminList<R extends Result>(fetcher: (params: Record<string, string | number | undefined>) => Promise<R>, filters: Record<string, string | number | undefined>) {
  const [data, setData] = useState<R | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const ticket = useRef(0);
  const key = JSON.stringify(filters);
  const fetchRef = useRef(fetcher);
  fetchRef.current = fetcher;

  // a changed filter starts again from page 1
  useEffect(() => { setPage(1); }, [key]);

  const load = useCallback(async () => {
    const mine = ++ticket.current;
    setState("loading");
    try {
      const r = await fetchRef.current({ ...(JSON.parse(key) as Record<string, string | number | undefined>), page });
      if (mine !== ticket.current) return;
      setData(r); setState("ready");
    } catch (e) {
      if (mine !== ticket.current) return;
      setError(errorMessage(e)); setState("error");
    }
  }, [key, page]);
  useEffect(() => { load(); }, [load]);

  return { data, items: (data?.items ?? []) as R["items"], pagination: data?.pagination, state, error, page, setPage, reload: load };
}

/** Debounces a fast-changing value (search boxes) so each keystroke doesn't hit the API. */
export function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

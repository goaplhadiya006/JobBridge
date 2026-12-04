import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { useHealth } from "@/hooks/useHealth";

function Row({ label, up, note }: { label: string; up: boolean; note?: string }) {
  const Icon = up ? CheckCircle2 : XCircle;
  return (
    <li className="flex items-start gap-3 py-2.5">
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${up ? "text-bridge dark:text-teal-400" : "text-red-600 dark:text-red-400"}`} aria-hidden />
      <div>
        <p className="text-sm font-semibold text-ink dark:text-slate-100">{label}: {up ? "running" : "not available"}</p>
        {!up && note && <p className="text-sm text-ink-soft dark:text-slate-400">{note}</p>}
      </div>
    </li>
  );
}

export default function SystemStatus() {
  const health = useHealth();
  return (
    <section aria-live="polite" className="rounded-lg border border-line dark:border-slate-800 bg-white dark:bg-slate-900/90 p-5 text-ink dark:text-slate-100 shadow-sm">
      <h2 className="text-base font-bold text-ink dark:text-slate-100">Live system check</h2>
      <p className="mb-2 text-sm text-ink-soft dark:text-slate-400">Read from the running backend, not hard-coded.</p>
      {health.phase === "loading" && (
        <p className="flex items-center gap-2 py-3 text-sm text-ink-soft dark:text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> Checking services…</p>
      )}
      {health.phase === "unreachable" && (
        <p className="py-3 text-sm text-red-700 dark:text-red-400">
          The API isn't responding. Run <code className="rounded bg-paper dark:bg-slate-800 border border-line/40 dark:border-slate-700 px-1">npm run dev</code> inside <code className="rounded bg-paper dark:bg-slate-800 border border-line/40 dark:border-slate-700 px-1">backend/</code>.
        </p>
      )}
      {health.phase === "ready" && (
        <ul className="divide-y divide-line dark:divide-slate-800">
          <Row label="API" up={health.data.api === "up"} />
          <Row label="MongoDB" up={health.data.database === "up"} note="Check MONGODB_URI and that MongoDB is running." />
          <Row label="AI service" up={health.data.mlService === "up"} note="AI service temporarily unavailable. The rest of the portal still works." />
        </ul>
      )}
    </section>
  );
}

import { ReactNode } from "react";

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line dark:border-slate-800 bg-white dark:bg-slate-900/60 px-6 py-12 text-center text-ink dark:text-slate-200">
      <p className="font-bold text-ink dark:text-slate-100">{title}</p>
      {children && <div className="mt-2 text-sm text-ink-soft dark:text-slate-400">{children}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-red-300 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 px-6 py-8 text-center text-sm text-red-800 dark:text-red-300">
      <p className="font-semibold">{message}</p>
      {onRetry && <button className="btn-ghost mt-3" onClick={onRetry}>Try again</button>}
    </div>
  );
}

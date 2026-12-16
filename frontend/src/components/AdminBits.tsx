import { ReactNode } from "react";
import { Search } from "lucide-react";
import { CardSkeletons } from "@/components/JobCard";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import type { Pagination as P } from "@/types";
import Pagination from "@/components/Pagination";

/** Title row + filter row shared by the admin list pages. */
export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <header className="admin-page-heading">
      <div className="admin-page-heading__copy">
        <p className="admin-page-heading__eyebrow"><span>Operations workspace</span><span aria-hidden="true">/</span><span>{title}</span></p>
        <h1>{title}</h1>
        {subtitle && <p className="admin-page-heading__description">{subtitle}</p>}
      </div>
      {children && <div className="admin-page-heading__actions">{children}</div>}
    </header>
  );
}

/** Shared canvas and layout boundary for every page in the admin workspace. */
export function AdminPageFrame({ children, pageName, className = "" }: { children: ReactNode; pageName?: string; className?: string }) {
  return (
    <div className={`admin-page${className ? ` ${className}` : ""}`} data-admin-page={pageName}>
      <div className="admin-page__content">{children}</div>
    </div>
  );
}

/** Consistent responsive search and filter surface for admin collection pages. */
export function AdminFilterBar({ children }: { children: ReactNode }) {
  return <div className="admin-filter-bar">{children}</div>;
}

export function SearchBox({ value, onChange, label, placeholder }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string }) {
  return (
    <label className="admin-search-box relative block min-w-0 flex-1 sm:min-w-[12rem]">
      <span className="sr-only">{label}</span>
      <Search className="absolute left-3 top-3 h-4 w-4 text-ink-soft dark:text-slate-400" aria-hidden />
      <input type="search" className="input pl-9" placeholder={placeholder ?? label} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function SelectFilter<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <label className="block min-w-0 flex-1 sm:flex-none">
      <span className="sr-only">{label}</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value as T)} aria-label={label}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "good" | "bad" | "warn" | "info" }) {
  const cls = {
    neutral: "bg-paper text-ink-soft dark:bg-slate-800 dark:text-slate-300",
    good: "bg-bridge-tint text-bridge-dark dark:bg-teal-950/60 dark:text-teal-300",
    bad: "bg-red-50 text-red-800 dark:bg-red-950/60 dark:text-red-300",
    warn: "bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
    info: "bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300",
  }[tone];
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{children}</span>;
}

/** Table with a horizontal scroll container (wide data never breaks the page on phones). */
export function DataTable({ head, children, caption }: { head: string[]; children: ReactNode; caption: string }) {
  const columnWidths: Record<string, number[]> = {
    companies: [24, 22, 17, 8, 13, 16],
    users: [20, 12, 12, 14, 16, 16, 10],
    jobs: [22, 21, 15, 10, 13, 19],
    internships: [22, 21, 15, 10, 13, 19],
    applications: [19, 20, 10, 18, 15, 18],
    skills: [20, 15, 27, 14, 24],
    "activity log": [19, 20, 16, 45],
    "top recommended jobs": [52, 18, 30],
  };
  const configuredWidths = columnWidths[caption.toLowerCase()];
  const widths = configuredWidths?.length === head.length && configuredWidths.reduce((sum, width) => sum + width, 0) === 100
    ? configuredWidths
    : undefined;
  const defaultWidth = 100 / head.length;

  return (
    <div className="admin-table-scroll-wrap">
      <div className="overflow-x-auto overscroll-x-contain rounded-xl border border-line dark:border-slate-800 bg-white dark:bg-slate-900/90 shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bridge" tabIndex={0} role="region" aria-label={`${caption} table, scrollable`}>
        <table className="data-table admin-data-table w-full min-w-0 text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <colgroup>
            {head.map((_, index) => <col key={index} style={{ width: `${widths?.[index] ?? defaultWidth}%` }} />)}
          </colgroup>
          <thead className="border-b border-line dark:border-slate-800 bg-paper dark:bg-slate-800/90 text-xs uppercase tracking-wide text-ink-soft dark:text-slate-400">
            <tr>{head.map((h) => <th key={h} scope="col" className={`px-4 py-2.5 font-semibold${h.toLowerCase() === "actions" ? " text-right" : ""}`}>{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line dark:divide-slate-800">{children}</tbody>
        </table>
      </div>
      <p className="admin-table-scroll-hint" aria-hidden="true">Swipe horizontally to see all columns <span>→</span></p>
    </div>
  );
}

interface ListProps { state: "loading" | "ready" | "error"; error: string; count: number; onRetry: () => void; empty: string; pagination?: P; onPage: (n: number) => void; children: ReactNode }
/** Skeleton while the first page loads, error with retry, empty state, then the table and pager. */
export function ListShell({ state, error, count, onRetry, empty, pagination, onPage, children }: ListProps) {
  if (state === "error") return <ErrorState message={error} onRetry={onRetry} />;
  if (state === "loading" && count === 0) return <CardSkeletons count={4} />;
  if (state === "ready" && count === 0) return <EmptyState title={empty} />;
  return (
    <div className={state === "loading" ? "opacity-60 transition-opacity duration-200" : "animate-admin-in"} aria-busy={state === "loading"}>
      {children}
      {pagination && <Pagination p={pagination} onPage={onPage} />}
    </div>
  );
}

export const shortDateTime = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

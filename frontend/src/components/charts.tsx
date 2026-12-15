import { ReactNode } from "react";
import type { CountItem, SeriesPoint } from "@/types";

/** Small dependency-free charts (plain SVG/HTML). They draw exactly the numbers they are given and say so when there is nothing to draw. */

export const CHART_COLORS = ["#0E7C86", "#E0A100", "#6B4FBB", "#D1495B", "#2F6FDE", "#6A8D3A", "#C2662D", "#7A8793"];

export function StatCard({ label, value, hint, icon }: { label: string; value: ReactNode; hint?: string; icon?: ReactNode }) {
  return (
    <div className="rounded-xl border border-line/80 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md sm:p-5 text-ink dark:text-slate-100">
      <div className="flex items-center justify-between gap-2 text-sm font-medium text-ink-soft dark:text-slate-400">
        <span>{label}</span>
        {icon && <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-bridge-tint dark:bg-teal-950/70 text-bridge-dark dark:text-teal-300">{icon}</span>}
      </div>
      <p className="mt-2 text-2xl font-extrabold tabular-nums tracking-tight sm:text-3xl text-ink dark:text-slate-100">{value}</p>
      {hint && <p className="mt-1 text-xs leading-5 text-ink-soft dark:text-slate-400">{hint}</p>}
    </div>
  );
}

export function ChartCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-line/80 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-5 shadow-sm sm:p-6 text-ink dark:text-slate-100">
      <h2 className="font-bold text-ink dark:text-slate-100">{title}</h2>
      {subtitle && <p className="mb-3 text-xs text-ink-soft dark:text-slate-400">{subtitle}</p>}
      <div className={subtitle ? "" : "mt-3"}>{children}</div>
    </section>
  );
}

export function NoData({ children = "No data yet." }: { children?: ReactNode }) {
  return <p className="rounded-md bg-paper dark:bg-slate-800/60 border border-line/40 dark:border-slate-800 px-3 py-6 text-center text-sm text-ink-soft dark:text-slate-400">{children}</p>;
}

/** Horizontal bars with the label and exact count on each row. Rows flagged `muted` (e.g. skills missing from the catalogue) are drawn in the accent colour. */
export function BarList({ items, color = CHART_COLORS[0], empty }: { items: (CountItem & { muted?: boolean })[]; color?: string; empty?: string }) {
  if (!items.length || items.every((i) => i.count === 0)) return <NoData>{empty}</NoData>;
  const max = Math.max(...items.map((i) => i.count), 1);
  return (
    <ul className="space-y-2">
      {items.map((i) => (
        <li key={i.label} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[minmax(0,12rem)_1fr_auto] text-ink dark:text-slate-200">
          <span className="truncate" title={i.label}>{i.label}</span>
          <span className="h-3 overflow-hidden rounded-full bg-paper dark:bg-slate-800" aria-hidden>
            <span className="block h-full rounded-full" style={{ width: `${Math.max(2, (i.count / max) * 100)}%`, background: i.muted ? CHART_COLORS[1] : color }} />
          </span>
          <span className="w-10 text-right font-semibold tabular-nums text-ink dark:text-slate-100">{i.count}</span>
        </li>
      ))}
    </ul>
  );
}

/** Vertical columns for a few ordered buckets, e.g. score ranges. */
export function Histogram({ items, color = CHART_COLORS[0], unit = "" }: { items: CountItem[]; color?: string; unit?: string }) {
  const total = items.reduce((s, i) => s + i.count, 0);
  if (!total) return <NoData />;
  const max = Math.max(...items.map((i) => i.count), 1);
  return (
    <div className="flex h-40 items-end gap-3" role="img" aria-label={items.map((i) => `${i.label}${unit}: ${i.count}`).join(", ")}>
      {items.map((i) => (
        <div key={i.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1 text-xs">
          <span className="font-semibold tabular-nums text-ink dark:text-slate-200">{i.count}</span>
          <span className="w-full rounded-t" style={{ height: `${(i.count / max) * 100}%`, minHeight: i.count ? 4 : 0, background: color }} />
          <span className="text-ink-soft dark:text-slate-400">{i.label}{unit}</span>
        </div>
      ))}
    </div>
  );
}

const niceMax = (n: number) => {
  if (n <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(n));
  return Math.ceil(n / pow) * pow; // 7 -> 10, 130 -> 200
};
const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** Multi-series line chart over days. Gaps are already zero-filled by the API, so the x axis is continuous. */
export function LineChart({ series, height = 200 }: { series: { name: string; points: SeriesPoint[] }[]; height?: number }) {
  const points = series[0]?.points ?? [];
  const all = series.flatMap((s) => s.points.map((p) => p.count));
  if (!points.length || all.every((c) => c === 0)) return <NoData>Nothing happened in this period.</NoData>;

  const W = 640, padL = 34, padR = 10, padT = 10, padB = 24;
  const top = niceMax(Math.max(...all));
  const x = (i: number) => padL + (points.length === 1 ? 0 : (i / (points.length - 1)) * (W - padL - padR));
  const y = (v: number) => padT + (1 - v / top) * (height - padT - padB);
  const ticks = [0, top / 2, top];
  const labelAt = [0, Math.floor((points.length - 1) / 2), points.length - 1];

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="block h-[220px] w-full text-slate-400 dark:text-slate-500 sm:h-[250px]" role="img" aria-label={series.map((s) => `${s.name}: ${s.points.reduce((a, p) => a + p.count, 0)} in total`).join("; ")}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="currentColor" strokeOpacity="0.3" strokeWidth="1" />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="currentColor">{Math.round(t)}</text>
          </g>
        ))}
        {labelAt.map((i, n) => (
          <text key={i} x={x(i)} y={height - 6} fontSize="11" fill="currentColor" textAnchor={n === 0 ? "start" : n === 2 ? "end" : "middle"}>{shortDate(points[i].date)}</text>
        ))}
        {series.map((s, si) => (
          <g key={s.name}>
            <polyline fill="none" stroke={CHART_COLORS[si % CHART_COLORS.length]} strokeWidth="2" strokeLinejoin="round" points={s.points.map((p, i) => `${x(i)},${y(p.count)}`).join(" ")} />
            {s.points.length <= 31 && s.points.map((p, i) => (
              <circle key={p.date} cx={x(i)} cy={y(p.count)} r="3" fill={CHART_COLORS[si % CHART_COLORS.length]}><title>{`${s.name}, ${shortDate(p.date)}: ${p.count}`}</title></circle>
            ))}
          </g>
        ))}
      </svg>
      <ul className="mt-2 flex flex-wrap gap-4 text-xs text-ink-soft dark:text-slate-400">
        {series.map((s, si) => (
          <li key={s.name} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: CHART_COLORS[si % CHART_COLORS.length] }} aria-hidden />
            <span className="text-ink dark:text-slate-300">{s.name}:</span> <strong className="tabular-nums text-ink dark:text-slate-100">{s.points.reduce((a, p) => a + p.count, 0)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A segmented bar for shares of a whole (application statuses, user roles). */
export function ShareBar({ items }: { items: CountItem[] }) {
  const total = items.reduce((s, i) => s + i.count, 0);
  if (!total) return <NoData />;
  return (
    <div>
      <div className="flex h-4 overflow-hidden rounded-full bg-paper dark:bg-slate-800" role="img" aria-label={items.map((i) => `${i.label}: ${i.count}`).join(", ")}>
        {items.map((i, n) => <span key={i.label} style={{ width: `${(i.count / total) * 100}%`, background: CHART_COLORS[n % CHART_COLORS.length] }} />)}
      </div>
      <ul className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 text-ink dark:text-slate-200">
        {items.map((i, n) => (
          <li key={i.label} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: CHART_COLORS[n % CHART_COLORS.length] }} aria-hidden />
            <span className="capitalize">{i.label.replace("_", " ")}</span>
            <span className="ml-auto whitespace-nowrap font-semibold tabular-nums text-ink dark:text-slate-100">{i.count} <span className="font-normal text-ink-soft dark:text-slate-400">({Math.round((i.count / total) * 100)}%)</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

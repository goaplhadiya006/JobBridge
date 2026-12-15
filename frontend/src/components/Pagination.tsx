import type { Pagination as P } from "@/types";

export default function Pagination({ p, onPage }: { p: P; onPage: (n: number) => void }) {
  if (p.pages <= 1) return null;
  return (
    <nav aria-label="Pagination" className="admin-pagination mt-6 flex items-center justify-between gap-3">
      <button className="btn-ghost" disabled={p.page <= 1} onClick={() => onPage(p.page - 1)}>Previous</button>
      <span className="text-sm text-ink-soft">Page {p.page} of {p.pages} ({p.total} results)</span>
      <button className="btn-ghost" disabled={p.page >= p.pages} onClick={() => onPage(p.page + 1)}>Next</button>
    </nav>
  );
}

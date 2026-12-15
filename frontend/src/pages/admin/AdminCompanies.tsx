import { useState } from "react";
import { Link } from "react-router-dom";
import { AdminFilterBar, AdminPageFrame, Badge, DataTable, ListShell, PageHeader, SearchBox, SelectFilter } from "@/components/AdminBits";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useToast } from "@/contexts/ToastContext";
import { useAdminList, useDebounced } from "@/hooks/useAdminList";
import { errorMessage } from "@/services/api";
import { companiesRequest, moderateCompanyRequest } from "@/services/adminService";
import type { AdminCompanyRow } from "@/types";
import { timeAgo } from "@/utils/format";

type Filter = "" | "verified" | "unverified" | "blocked";

export default function AdminCompanies() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("");
  const [sort, setSort] = useState<"newest" | "oldest" | "name">("newest");
  const [target, setTarget] = useState<AdminCompanyRow | null>(null);
  const [busy, setBusy] = useState(false);
  const search = useDebounced(q);
  const list = useAdminList((p) => companiesRequest(p), {
    q: search,
    sort,
    verified: filter === "verified" ? "true" : filter === "unverified" ? "false" : undefined,
    blocked: filter === "blocked" ? "true" : undefined,
  });

  async function change(c: AdminCompanyRow, change: { isBlocked?: boolean; isVerified?: boolean }, message: string) {
    setBusy(true);
    try { await moderateCompanyRequest(c._id, change); toast.success(message); setTarget(null); list.reload(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <AdminPageFrame pageName="companies">
      <PageHeader title="Companies" subtitle="Verify genuine employers; block a company to hide it and its jobs." />
      <AdminFilterBar>
        <SearchBox value={q} onChange={setQ} label="Search companies" placeholder="Search by company name" />
        <SelectFilter label="Filter" value={filter} onChange={setFilter} options={[{ value: "", label: "All companies" }, { value: "verified", label: "Verified" }, { value: "unverified", label: "Not verified" }, { value: "blocked", label: "Blocked" }]} />
        <SelectFilter label="Sort companies" value={sort} onChange={setSort} options={[{ value: "newest", label: "Newest first" }, { value: "oldest", label: "Oldest first" }, { value: "name", label: "Name A–Z" }]} />
      </AdminFilterBar>
      <ListShell state={list.state} error={list.error} count={list.items.length} onRetry={list.reload} empty="No companies match these filters" pagination={list.pagination} onPage={list.setPage}>
        <DataTable caption="Companies" head={["Company", "Owner", "Status", "Listings", "Created", "Actions"]}>
          {list.items.map((c) => (
            <tr key={c._id}>
              <td className="px-4 py-3"><Link to={`/companies/${c.slug}`} className="font-semibold hover:text-bridge">{c.name}</Link><p className="text-xs text-ink-soft">{[c.industry, c.location].filter(Boolean).join(" · ") || "—"}</p></td>
              <td className="px-4 py-3"><p>{c.owner?.name ?? "—"}</p><p className="text-xs text-ink-soft">{c.owner?.email}</p></td>
              <td className="px-4 py-3"><div className="flex flex-wrap gap-1">{c.isBlocked ? <Badge tone="bad">Blocked</Badge> : <Badge tone="good">Visible</Badge>}{c.isVerified && <Badge tone="info">Verified</Badge>}</div></td>
              <td className="px-4 py-3 tabular-nums">{c.jobCount}</td>
              <td className="px-4 py-3 text-ink-soft">{timeAgo(c.createdAt)}</td>
              <td className="px-4 py-3"><div className="flex justify-end gap-2">
                <button className="btn-ghost" disabled={busy} onClick={() => change(c, { isVerified: !c.isVerified }, c.isVerified ? "Verification removed" : `${c.name} verified`)}>{c.isVerified ? "Unverify" : "Verify"}</button>
                {c.isBlocked ? <button className="btn-ghost" disabled={busy} onClick={() => change(c, { isBlocked: false }, `${c.name} unblocked`)}>Unblock</button>
                  : <button className="btn-ghost text-red-700" onClick={() => setTarget(c)}>Block</button>}
              </div></td>
            </tr>
          ))}
        </DataTable>
      </ListShell>
      <ConfirmDialog open={Boolean(target)} title={`Block ${target?.name ?? "this company"}?`} message="The company and all its jobs disappear from search and new applications stop. You can unblock it later."
        confirmLabel="Block" busy={busy} onConfirm={() => target && change(target, { isBlocked: true }, `${target.name} blocked`)} onCancel={() => setTarget(null)} />
    </AdminPageFrame>
  );
}

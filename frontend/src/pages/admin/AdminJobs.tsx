import { useState } from "react";
import { Link } from "react-router-dom";
import { AdminFilterBar, AdminPageFrame, Badge, DataTable, ListShell, PageHeader, SearchBox, SelectFilter } from "@/components/AdminBits";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useToast } from "@/contexts/ToastContext";
import { useAdminList, useDebounced } from "@/hooks/useAdminList";
import { errorMessage } from "@/services/api";
import { adminJobsRequest, deleteJobRequest, moderateJobRequest } from "@/services/adminService";
import type { AdminJobRow, JobStatus } from "@/types";
import { JOB_CATEGORIES, timeAgo, typeLabel } from "@/utils/format";

const STATUS_TONE: Record<JobStatus, "neutral" | "good" | "bad"> = { draft: "neutral", published: "good", closed: "bad" };

export default function AdminJobs({ kind }: { kind: "jobs" | "internships" }) {
  const toast = useToast();
  const noun = kind === "jobs" ? "job" : "internship";
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | JobStatus>("");
  const [moderation, setModeration] = useState<"" | "true" | "false">("");
  const [category, setCategory] = useState("");
  const [toBlock, setToBlock] = useState<AdminJobRow | null>(null);
  const [toDelete, setToDelete] = useState<AdminJobRow | null>(null);
  const [busy, setBusy] = useState(false);
  const search = useDebounced(q);
  const list = useAdminList((p) => adminJobsRequest(kind, p), { q: search, status, blocked: moderation, category });

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    try { await action(); toast.success(success); setToBlock(null); setToDelete(null); list.reload(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <AdminPageFrame pageName={kind}>
      <PageHeader title={kind === "jobs" ? "Jobs" : "Internships"} subtitle={`Moderate ${noun} listings. A blocked ${noun} is hidden from search and the recruiter can't republish it.`} />
      <AdminFilterBar>
        <SearchBox value={q} onChange={setQ} label={`Search ${noun}s`} placeholder="Search by title" />
        <SelectFilter label="Status" value={status} onChange={setStatus} options={[{ value: "", label: "Any status" }, { value: "published", label: "Published" }, { value: "draft", label: "Draft" }, { value: "closed", label: "Closed" }]} />
        <SelectFilter label="Moderation" value={moderation} onChange={setModeration} options={[{ value: "", label: "Any moderation" }, { value: "false", label: "Not blocked" }, { value: "true", label: "Blocked" }]} />
        <SelectFilter label="Category" value={category} onChange={setCategory} options={[{ value: "", label: "All categories" }, ...JOB_CATEGORIES.map((c) => ({ value: c as string, label: c }))]} />
      </AdminFilterBar>
      <ListShell state={list.state} error={list.error} count={list.items.length} onRetry={list.reload} empty={`No ${noun}s match these filters`} pagination={list.pagination} onPage={list.setPage}>
        <DataTable caption={kind} head={["Title", "Company / posted by", "Status", "Applications", "Created", "Actions"]}>
          {list.items.map((j) => (
            <tr key={j._id}>
              <td className="px-4 py-3"><Link to={`/jobs/${j._id}`} className="font-semibold hover:text-bridge">{j.title}</Link><p className="text-xs text-ink-soft">{typeLabel(j.type)} · {j.category} · {j.location}</p></td>
              <td className="px-4 py-3"><p>{j.company?.name ?? "—"}</p><p className="text-xs text-ink-soft">{j.postedBy?.email}</p></td>
              <td className="px-4 py-3"><div className="flex flex-wrap gap-1"><Badge tone={STATUS_TONE[j.status]}>{j.status}</Badge>{j.isBlocked && <Badge tone="bad">Blocked</Badge>}</div></td>
              <td className="px-4 py-3 tabular-nums">{j.applicationCount}</td>
              <td className="px-4 py-3 text-ink-soft">{timeAgo(j.createdAt)}</td>
              <td className="px-4 py-3"><div className="flex justify-end gap-2">
                {j.isBlocked ? <button className="btn-ghost" disabled={busy} onClick={() => run(() => moderateJobRequest(j._id, false), `${j.title} unblocked`)}>Unblock</button>
                  : <button className="btn-ghost" onClick={() => setToBlock(j)}>Block</button>}
                <button className="btn-ghost text-red-700" onClick={() => setToDelete(j)}>Delete</button>
              </div></td>
            </tr>
          ))}
        </DataTable>
      </ListShell>
      <ConfirmDialog open={Boolean(toBlock)} title={`Block "${toBlock?.title ?? ""}"?`} message="It disappears from search and nobody can apply. The recruiter keeps the listing but can't republish it until you unblock it."
        confirmLabel="Block" busy={busy} onConfirm={() => toBlock && run(() => moderateJobRequest(toBlock._id, true), `${toBlock.title} blocked`)} onCancel={() => setToBlock(null)} />
      <ConfirmDialog open={Boolean(toDelete)} title={`Delete "${toDelete?.title ?? ""}"?`} message="This permanently removes the listing together with its applications and bookmarks. It can't be undone."
        confirmLabel="Delete" busy={busy} onConfirm={() => toDelete && run(() => deleteJobRequest(toDelete._id), `${toDelete.title} deleted`)} onCancel={() => setToDelete(null)} />
    </AdminPageFrame>
  );
}

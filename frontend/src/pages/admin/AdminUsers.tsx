import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AdminFilterBar, AdminPageFrame, Badge, DataTable, ListShell, PageHeader, SearchBox, SelectFilter, shortDateTime } from "@/components/AdminBits";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { useAdminList, useDebounced } from "@/hooks/useAdminList";
import { errorMessage } from "@/services/api";
import { blockUserRequest, usersRequest } from "@/services/adminService";
import type { AdminUserRow, UserRole } from "@/types";

const ROLE_LABEL: Record<UserRole, string> = { job_seeker: "Job seeker", recruiter: "Recruiter", admin: "Admin" };

export default function AdminUsers() {
  const toast = useToast();
  const { user: me } = useAuth();
  const [params] = useSearchParams();
  const [q, setQ] = useState("");
  const [role, setRole] = useState<UserRole | "">("");
  const [blocked, setBlocked] = useState<"" | "true" | "false">(params.get("blocked") === "true" ? "true" : "");
  const [sort, setSort] = useState<"newest" | "oldest" | "name">("newest");
  const [target, setTarget] = useState<AdminUserRow | null>(null);
  const [busy, setBusy] = useState(false);
  const search = useDebounced(q);
  const list = useAdminList((p) => usersRequest(p), { q: search, role, blocked, sort });

  async function setBlockedState(u: AdminUserRow, value: boolean) {
    setBusy(true);
    try {
      await blockUserRequest(u._id, value);
      toast.success(value ? `${u.name} was blocked` : `${u.name} was unblocked`);
      setTarget(null); list.reload();
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <AdminPageFrame pageName="users">
      <PageHeader title="Users" subtitle="Job seekers, recruiters and admins. Blocking signs the person out immediately." />
      <AdminFilterBar>
        <SearchBox value={q} onChange={setQ} label="Search users" placeholder="Search by name or email" />
        <SelectFilter label="Role" value={role} onChange={setRole} options={[{ value: "", label: "All roles" }, { value: "job_seeker", label: "Job seekers" }, { value: "recruiter", label: "Recruiters" }, { value: "admin", label: "Admins" }]} />
        <SelectFilter label="Status" value={blocked} onChange={setBlocked} options={[{ value: "", label: "Any status" }, { value: "false", label: "Active" }, { value: "true", label: "Blocked" }]} />
        <SelectFilter label="Sort users" value={sort} onChange={setSort} options={[{ value: "newest", label: "Newest first" }, { value: "oldest", label: "Oldest first" }, { value: "name", label: "Name A–Z" }]} />
      </AdminFilterBar>
      <ListShell state={list.state} error={list.error} count={list.items.length} onRetry={list.reload} empty="No users match these filters" pagination={list.pagination} onPage={list.setPage}>
        <DataTable caption="Users" head={["User", "Role", "Status", "Activity", "Last login", "Joined", "Actions"]}>
          {list.items.map((u) => (
            <tr key={u._id}>
              <td className="px-4 py-3"><p className="font-semibold">{u.name}</p><p className="text-xs text-ink-soft">{u.email}</p></td>
              <td className="px-4 py-3"><Badge tone={u.role === "admin" ? "info" : "neutral"}>{ROLE_LABEL[u.role]}</Badge></td>
              <td className="px-4 py-3">{u.isBlocked ? <Badge tone="bad">Blocked</Badge> : <Badge tone="good">Active</Badge>}</td>
              <td className="px-4 py-3 text-ink-soft">{u.role === "job_seeker" ? `${u.applicationCount} application${u.applicationCount === 1 ? "" : "s"}` : u.role === "recruiter" ? `${u.jobCount} listing${u.jobCount === 1 ? "" : "s"}` : "—"}</td>
              <td className="px-4 py-3 text-ink-soft">{shortDateTime(u.lastLoginAt)}</td>
              <td className="px-4 py-3 text-ink-soft">{shortDateTime(u.createdAt)}</td>
              <td className="px-4 py-3 text-right">
                {u.role === "admin" || u._id === me?._id ? <span className="text-xs text-ink-soft">—</span>
                  : u.isBlocked ? <button className="btn-ghost" onClick={() => setBlockedState(u, false)} disabled={busy}>Unblock</button>
                  : <button className="btn-ghost text-red-700" onClick={() => setTarget(u)}>Block</button>}
              </td>
            </tr>
          ))}
        </DataTable>
      </ListShell>
      <ConfirmDialog open={Boolean(target)} title={`Block ${target?.name ?? "this user"}?`}
        message={target?.role === "recruiter" ? "They will be signed out, and their company and its jobs will be hidden until you unblock them." : "They will be signed out and unable to log in until you unblock them."}
        confirmLabel="Block" busy={busy} onConfirm={() => target && setBlockedState(target, true)} onCancel={() => setTarget(null)} />
    </AdminPageFrame>
  );
}

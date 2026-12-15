import { useState } from "react";
import { Link } from "react-router-dom";
import { AdminFilterBar, AdminPageFrame, DataTable, ListShell, PageHeader, SearchBox, SelectFilter, shortDateTime } from "@/components/AdminBits";
import ScoreBadge from "@/components/ScoreBadge";
import { useToast } from "@/contexts/ToastContext";
import { useAdminList, useDebounced } from "@/hooks/useAdminList";
import { errorMessage } from "@/services/api";
import { adminApplicationsRequest, setApplicationStatusRequest } from "@/services/adminService";
import type { AdminApplicationRow, ApplicationStatus } from "@/types";
import { RECRUITER_APPLICATION_STATUS_OPTIONS } from "@/utils/format";

export default function AdminApplications() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | ApplicationStatus>("");
  const [scored, setScored] = useState<"" | "true" | "false">("");
  const [sort, setSort] = useState<"newest" | "match">("newest");
  const search = useDebounced(q);
  const list = useAdminList((p) => adminApplicationsRequest(p), { q: search, status, scored, sort });

  async function changeStatus(a: AdminApplicationRow, next: ApplicationStatus) {
    try { await setApplicationStatusRequest(a._id, next); toast.success("Status updated. The applicant was notified."); list.reload(); }
    catch (e) { toast.error(errorMessage(e)); }
  }

  return (
    <AdminPageFrame pageName="applications">
      <PageHeader title="Applications" subtitle="Every application on the platform. Match scores come from the ML service when the application was sent." />
      <AdminFilterBar>
        <SearchBox value={q} onChange={setQ} label="Search applications" placeholder="Search by applicant or job title" />
        <SelectFilter label="Status" value={status} onChange={setStatus} options={[{ value: "", label: "Any status" }, ...RECRUITER_APPLICATION_STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label }))]} />
        <SelectFilter label="AI score" value={scored} onChange={setScored} options={[{ value: "", label: "Scored or not" }, { value: "true", label: "Scored" }, { value: "false", label: "Not scored" }]} />
        <SelectFilter label="Sort" value={sort} onChange={setSort} options={[{ value: "newest", label: "Newest first" }, { value: "match", label: "Best match first" }]} />
      </AdminFilterBar>
      <ListShell state={list.state} error={list.error} count={list.items.length} onRetry={list.reload} empty="No applications match these filters" pagination={list.pagination} onPage={list.setPage}>
        <DataTable caption="Applications" head={["Applicant", "Job", "AI match", "Skills gap", "Status", "Applied"]}>
          {list.items.map((a) => (
            <tr key={a._id}>
              <td className="px-4 py-3"><p className="font-semibold">{a.user?.name ?? "Deleted user"}</p><p className="text-xs text-ink-soft">{a.user?.email}</p></td>
              <td className="px-4 py-3">{a.job ? <Link to={`/jobs/${a.job._id}`} className="font-semibold hover:text-bridge">{a.job.title}</Link> : "Deleted job"}<p className="text-xs text-ink-soft">{a.job?.company?.name}</p></td>
              <td className="px-4 py-3">{a.matchScore === undefined ? <span className="text-xs text-ink-soft">Not scored</span> : <ScoreBadge score={a.matchScore} />}</td>
              <td className="px-4 py-3 text-xs text-ink-soft"><span className="wrap block max-w-[16rem]">{a.matchScore === undefined ? "—" : a.missingSkills.length ? `Missing: ${a.missingSkills.slice(0, 3).join(", ")}${a.missingSkills.length > 3 ? ` +${a.missingSkills.length - 3}` : ""}` : "None missing"}</span></td>
              <td className="px-4 py-3">
                <select aria-label={`Status for ${a.user?.name ?? "applicant"}`} className="input py-1.5" value={a.status} onChange={(e) => changeStatus(a, e.target.value as ApplicationStatus)}>
                  {RECRUITER_APPLICATION_STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </td>
              <td className="px-4 py-3 text-ink-soft">{shortDateTime(a.createdAt)}</td>
            </tr>
          ))}
        </DataTable>
      </ListShell>
    </AdminPageFrame>
  );
}

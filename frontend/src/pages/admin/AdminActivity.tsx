import { useState } from "react";
import { AdminFilterBar, AdminPageFrame, Badge, DataTable, ListShell, PageHeader, SearchBox, SelectFilter, shortDateTime } from "@/components/AdminBits";
import { useAdminList, useDebounced } from "@/hooks/useAdminList";
import { activityRequest } from "@/services/adminService";

const label = (a: string) => a.replace(/_/g, " ");
const tone = (a: string) => (/blocked|deleted/.test(a) ? "bad" : /moderated|status/.test(a) ? "warn" : /login|logout|registered/.test(a) ? "neutral" : "info");

export default function AdminActivity() {
  const [q, setQ] = useState("");
  const [action, setAction] = useState("");
  const search = useDebounced(q);
  const list = useAdminList((p) => activityRequest(p), { q: search, action });
  const actions = list.data?.actions ?? [];

  return (
    <AdminPageFrame pageName="activity">
      <PageHeader title="Activity log" subtitle="An append-only record of important events: sign-ins, listings, applications, moderation. No IP addresses, passwords or resume text are recorded." />
      <AdminFilterBar>
        <SearchBox value={q} onChange={setQ} label="Search activity" placeholder="Search the description" />
        <SelectFilter label="Action" value={action} onChange={setAction} options={[{ value: "", label: "All actions" }, ...actions.map((a) => ({ value: a, label: label(a) }))]} />
      </AdminFilterBar>
      <ListShell state={list.state} error={list.error} count={list.items.length} onRetry={list.reload} empty="No activity matches these filters" pagination={list.pagination} onPage={list.setPage}>
        <DataTable caption="Activity log" head={["When", "Who", "Action", "What happened"]}>
          {list.items.map((e) => (
            <tr key={e._id}>
              <td className="whitespace-nowrap px-4 py-3 text-ink-soft">{shortDateTime(e.createdAt)}</td>
              <td className="px-4 py-3">{e.actorName ?? <span className="text-ink-soft">Visitor / system</span>}{e.actorRole && <p className="text-xs capitalize text-ink-soft">{e.actorRole.replace("_", " ")}</p>}</td>
              <td className="px-4 py-3"><Badge tone={tone(e.action)}>{label(e.action)}</Badge></td>
              <td className="px-4 py-3">{e.summary}</td>
            </tr>
          ))}
        </DataTable>
      </ListShell>
    </AdminPageFrame>
  );
}

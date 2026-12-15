import { useState } from "react";
import { Check, CheckCheck, Inbox, Mail, RotateCcw, Send, Trash2, UserRound } from "lucide-react";
import { AdminPageFrame, Badge, ListShell, PageHeader, shortDateTime } from "@/components/AdminBits";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useToast } from "@/contexts/ToastContext";
import { useAdminList } from "@/hooks/useAdminList";
import { errorMessage } from "@/services/api";
import { deleteMessageRequest, messagesRequest, setMessageStatusRequest } from "@/services/adminService";
import type { ContactMessageRow, MessageStatus } from "@/types";

const TABS: { value: "" | MessageStatus; label: string; icon: typeof Inbox }[] = [
  { value: "", label: "All messages", icon: Inbox },
  { value: "new", label: "New", icon: Mail },
  { value: "read", label: "Read", icon: Check },
  { value: "resolved", label: "Resolved", icon: CheckCheck },
];
const TONE: Record<MessageStatus, "warn" | "info" | "good"> = { new: "warn", read: "info", resolved: "good" };

export default function AdminMessages() {
  const toast = useToast();
  const [status, setStatus] = useState<"" | MessageStatus>("");
  const [toDelete, setToDelete] = useState<ContactMessageRow | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState(false);
  const [updatingId, setUpdatingId] = useState("");
  const list = useAdminList((p) => messagesRequest(p), { status });
  const counts = list.data?.counts;
  const total = counts ? counts.new + counts.read + counts.resolved : undefined;
  const selected = list.items.find((m) => m._id === selectedId) ?? list.items[0];

  async function mark(m: ContactMessageRow, next: MessageStatus) {
    setUpdatingId(m._id);
    try {
      await setMessageStatusRequest(m._id, next);
      toast.success(next === "resolved" ? "Message marked resolved" : next === "read" ? "Message marked read" : "Message marked unread");
      list.reload();
    } catch (e) { toast.error(errorMessage(e)); } finally { setUpdatingId(""); }
  }
  async function remove() {
    if (!toDelete) return;
    setBusy(true);
    try { await deleteMessageRequest(toDelete._id); toast.success("Message deleted"); setToDelete(null); list.reload(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <AdminPageFrame pageName="messages">
      <PageHeader title="Messages" subtitle="Read and manage contact requests sent through the public JobBridge site." />

      <section className="admin-message-inbox overflow-hidden rounded-2xl border border-line bg-white shadow-sm" aria-label="Contact message inbox">
        <div className="flex gap-1 overflow-x-auto border-b border-line bg-[#F8FAFB] px-3 pt-3 sm:px-5">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const value = tab.value === "" ? total : counts?.[tab.value];
            const selected = status === tab.value;
            return <button key={tab.value} type="button" aria-pressed={selected} onClick={() => { setStatus(tab.value); setSelectedId(""); }} className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-xs font-bold transition sm:px-4 sm:text-sm ${selected ? "border-bridge text-bridge-dark" : "border-transparent text-ink-soft hover:border-line hover:text-ink"}`}>
              <Icon size={15} aria-hidden />{tab.label}<span className={`rounded-full px-2 py-0.5 text-[10px] tabular-nums ${selected ? "bg-bridge-tint text-bridge-dark" : "bg-white text-ink-soft ring-1 ring-line"}`}>{value ?? "—"}</span>
            </button>;
          })}
        </div>

        <div className="p-3 sm:p-5">
          <ListShell state={list.state} error={list.error} count={list.items.length} onRetry={list.reload} empty={status ? `No ${status} messages` : "No messages yet"} pagination={list.pagination} onPage={list.setPage}>
            <div className="grid gap-3 lg:grid-cols-[minmax(17rem,.8fr)_minmax(0,1.5fr)]">
              <div className="overflow-hidden rounded-xl border border-line bg-white">
                <div className="flex items-center justify-between border-b border-line bg-[#F8FAFB] px-4 py-3"><h2 className="text-sm font-extrabold">{status ? `${status[0].toUpperCase()}${status.slice(1)}` : "Inbox"}</h2><span className="text-xs text-ink-soft">{list.pagination?.total ?? list.items.length} total</span></div>
                <ul className="max-h-[34rem] divide-y divide-line overflow-y-auto">
                  {list.items.map((m) => <li key={m._id}>
                    <button type="button" aria-current={selected?._id === m._id ? "true" : undefined} onClick={() => setSelectedId(m._id)} className={`w-full border-l-[3px] px-4 py-4 text-left transition hover:bg-[#F7FAFB] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-bridge ${selected?._id === m._id ? "border-l-bridge bg-bridge-tint/40" : "border-l-transparent"}`}>
                      <div className="flex items-start justify-between gap-2"><span className={`line-clamp-1 text-sm ${m.status === "new" ? "font-extrabold text-ink" : "font-bold text-ink/85"}`}>{m.subject}</span><Badge tone={TONE[m.status]}>{m.status}</Badge></div>
                      <p className="mt-1.5 text-xs font-semibold text-ink-soft">{m.name}</p><p className="mt-1 line-clamp-2 text-xs leading-5 text-ink-soft">{m.message}</p>
                      <time className="mt-2 block text-[10px] text-ink-soft" dateTime={m.createdAt}>{shortDateTime(m.createdAt)}</time>
                    </button>
                  </li>)}
                </ul>
              </div>

              {selected ? <article className="min-h-72 rounded-xl border border-line bg-white p-5 sm:p-7">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-5"><div className="min-w-0"><p className="text-[10px] font-extrabold uppercase tracking-[.16em] text-bridge-dark">Message details</p><h2 className="mt-2 break-words text-xl font-extrabold tracking-tight sm:text-2xl">{selected.subject}</h2></div><Badge tone={TONE[selected.status]}>{selected.status}</Badge></div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-4 text-sm"><span className="grid h-10 w-10 place-items-center rounded-full bg-bridge-tint text-bridge-dark"><UserRound size={18} aria-hidden /></span><div className="min-w-0"><p className="font-bold">{selected.name}{selected.user && <span className="ml-2 align-middle"><Badge>Member</Badge></span>}</p><a href={`mailto:${selected.email}`} className="break-all text-xs text-bridge-dark underline underline-offset-2">{selected.email}</a></div><time className="ml-auto text-xs text-ink-soft" dateTime={selected.createdAt}>{shortDateTime(selected.createdAt)}</time></div>
                <div className="min-h-32 whitespace-pre-wrap break-words py-5 text-sm leading-7 text-ink">{selected.message}</div>
                <div className="flex flex-wrap gap-2 border-t border-line pt-4">
                  <a className="btn-primary min-h-10 px-4 py-2 text-xs" href={`mailto:${selected.email}?subject=${encodeURIComponent(`Re: ${selected.subject}`)}`} onClick={() => selected.status === "new" && mark(selected, "read")}><Send size={15} aria-hidden /> Reply by email</a>
                  {selected.status !== "read" && <button className="btn-ghost min-h-10 px-3 py-2 text-xs" disabled={updatingId === selected._id} onClick={() => mark(selected, "read")}><Check size={15} aria-hidden /> Mark read</button>}
                  {selected.status !== "resolved" && <button className="btn-ghost min-h-10 px-3 py-2 text-xs" disabled={updatingId === selected._id} onClick={() => mark(selected, "resolved")}><CheckCheck size={15} aria-hidden /> Resolve</button>}
                  {selected.status !== "new" && <button className="btn-ghost min-h-10 px-3 py-2 text-xs" disabled={updatingId === selected._id} onClick={() => mark(selected, "new")}><RotateCcw size={14} aria-hidden /> Mark unread</button>}
                  <button className="btn-ghost min-h-10 px-3 py-2 text-xs text-red-700 hover:bg-red-50" onClick={() => setToDelete(selected)}><Trash2 size={14} aria-hidden /> Delete</button>
                </div>
              </article> : <div className="hidden rounded-xl border border-dashed border-line bg-[#F8FAFB] lg:grid lg:place-items-center"><p className="text-sm text-ink-soft">Select a message to read it.</p></div>}
            </div>
          </ListShell>
        </div>
      </section>
      <ConfirmDialog open={Boolean(toDelete)} title="Delete this message?" message="It will be permanently removed." confirmLabel="Delete" busy={busy} onConfirm={remove} onCancel={() => setToDelete(null)} />
    </AdminPageFrame>
  );
}

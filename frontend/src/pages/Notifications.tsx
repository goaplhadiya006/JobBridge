import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CardSkeletons } from "@/components/JobCard";
import Pagination from "@/components/Pagination";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { useToast } from "@/contexts/ToastContext";
import { errorMessage } from "@/services/api";
import { markAllReadRequest, markReadRequest, notificationsRequest } from "@/services/applicationService";
import type { AppNotification, Pagination as P } from "@/types";
import { timeAgo } from "@/utils/format";

export default function Notifications() {
  const toast = useToast();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [pagination, setPagination] = useState<P | null>(null);
  const [page, setPage] = useState(1);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const changed = (count: number) => {
    window.dispatchEvent(new CustomEvent<number>("notifications:count", { detail: count }));
    window.dispatchEvent(new Event("notifications:changed"));
  };

  const load = useCallback(async () => {
    setState("loading");
    try { const r = await notificationsRequest(page); setItems(r.notifications); setUnread(r.unreadCount); changed(r.unreadCount); setPagination(r.pagination); setState("ready"); }
    catch (e) { setError(errorMessage(e)); setState("error"); }
  }, [page]);
  useEffect(() => { load(); }, [load]);

  async function read(n: AppNotification) {
    if (n.isRead) return;
    try { await markReadRequest(n._id); setItems((all) => all.map((x) => (x._id === n._id ? { ...x, isRead: true } : x))); const nextUnread = Math.max(0, unread - 1); setUnread(nextUnread); changed(nextUnread); } catch { /* non-critical */ }
  }
  async function readAll() {
    try { await markAllReadRequest(); setItems((all) => all.map((x) => ({ ...x, isRead: true }))); setUnread(0); changed(0); } catch (e) { toast.error(errorMessage(e)); }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">Notifications</h1>
        {unread > 0 && <button className="btn-ghost" onClick={readAll}>Mark all as read</button>}
      </div>
      {state === "loading" && <CardSkeletons count={3} />}
      {state === "error" && <ErrorState message={error} onRetry={load} />}
      {state === "ready" && items.length === 0 && <EmptyState title="Nothing here yet">You'll be notified about applications and status changes.</EmptyState>}
      {state === "ready" && items.length > 0 && (
        <ul className="space-y-2">
          {items.map((n) => (
            <li key={n._id} className={`rounded-lg border p-4 ${n.isRead ? "border-line bg-white" : "border-bridge bg-bridge-tint"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{n.title}</p>
                  <p className="text-sm">{n.message}</p>
                  <p className="mt-1 text-xs text-ink-soft">{timeAgo(n.createdAt)}</p>
                </div>
                <div className="flex shrink-0 flex-col gap-1 text-sm">
                  {n.link && <Link to={n.link} className="text-bridge-dark underline" onClick={() => read(n)}>View</Link>}
                  {!n.isRead && <button className="text-left text-ink-soft hover:underline" onClick={() => read(n)}>Mark read</button>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {pagination && <Pagination p={pagination} onPage={setPage} />}
    </div>
  );
}

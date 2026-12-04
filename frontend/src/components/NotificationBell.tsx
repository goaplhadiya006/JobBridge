import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bell } from "lucide-react";
import { unreadCountRequest } from "@/services/applicationService";
import { useAuth } from "@/contexts/AuthContext";

/** Polls the unread count; failures are silent so a network blip never disturbs the header. */
export default function NotificationBell({ className }: { className?: string } = {}) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const normalizedPathname = pathname.replace(/\/+$/, "") || "/";
  const pageProvidesUnreadCount =
    normalizedPathname === "/dashboard" ||
    normalizedPathname === "/dashboard/notifications" ||
    normalizedPathname === "/notifications";
  const [count, setCount] = useState(0);

  useEffect(() => {
    let alive = true;
    const receiveCount = (event: Event) => {
      const next = (event as CustomEvent<number>).detail;
      if (alive && Number.isFinite(next)) setCount(Math.max(0, next));
    };
    window.addEventListener("notifications:count", receiveCount);
    if (pageProvidesUnreadCount) {
      return () => {
        alive = false;
        window.removeEventListener("notifications:count", receiveCount);
      };
    }
    const load = () => unreadCountRequest().then((n) => alive && setCount(n)).catch(() => undefined);
    load();
    const t = setInterval(load, 60000);
    window.addEventListener("notifications:changed", load);
    return () => {
      alive = false;
      clearInterval(t);
      window.removeEventListener("notifications:changed", load);
      window.removeEventListener("notifications:count", receiveCount);
    };
  }, [pageProvidesUnreadCount]);

  return (
    <Link
      to={user?.role === "job_seeker" ? "/dashboard/notifications" : "/notifications"}
      className={
        className ||
        "relative flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full text-slate-600 hover:text-bridge hover:bg-slate-100/80 border border-slate-200/70 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-bridge"
      }
      aria-label={count ? `Notifications, ${count} unread` : "Notifications"}
    >
      <Bell className="h-4 w-4" aria-hidden />
      {count > 0 && (
        <span className="absolute -top-1 -right-1 flex h-4 min-w-[1.05rem] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white shadow-xs ring-2 ring-white animate-pulse">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}

import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BellOff } from "lucide-react";
import { unsubscribeJobAlertRequest } from "@/services/jobAlertService";

export default function UnsubscribeJobAlert() {
  const { id = "" } = useParams();
  const token = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
  const [state, setState] = useState<"ready" | "busy" | "done" | "error">("ready");
  const [message, setMessage] = useState("");
  const unsubscribe = async () => {
    if (!token) { setState("error"); setMessage("This unsubscribe link is missing its verification token."); return; }
    setState("busy");
    try { await unsubscribeJobAlertRequest(id, token); setState("done"); }
    catch { setState("error"); setMessage("We could not update this alert. You can manage it from your JobBridge dashboard."); }
  };
  return <main className="mx-auto flex min-h-[60vh] max-w-xl items-center px-4 py-12"><section className="w-full rounded-2xl border border-line bg-white p-6 text-center shadow-sm sm:p-8"><BellOff className="mx-auto h-9 w-9 text-bridge" aria-hidden /><h1 className="mt-3 text-2xl font-extrabold">Job alert email preferences</h1>{state === "done" ? <p className="mt-3 text-ink-soft">Email digests for this alert are now unsubscribed. In-app alerts are unchanged.</p> : state === "error" ? <p className="mt-3 text-ink-soft" role="alert">{message}</p> : <><p className="mt-3 text-ink-soft">Unsubscribe from email digests for this one saved alert. Other alerts and in-app notifications are unchanged.</p><button className="btn-primary mt-5" disabled={state === "busy"} onClick={() => void unsubscribe()}>{state === "busy" ? "Updating…" : "Unsubscribe from this alert"}</button></>}{(state === "done" || state === "error") && <Link to="/dashboard/job-alerts" className="mt-5 inline-flex text-bridge underline">Manage my job alerts</Link>}</section></main>;
}

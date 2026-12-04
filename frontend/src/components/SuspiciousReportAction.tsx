import { useState } from "react";
import { Link } from "react-router-dom";
import { Flag } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { errorMessage } from "@/services/api";
import { createModerationReport, type ReportReason, type ReportTarget } from "@/services/moderationService";

const reasons: { value: ReportReason; label: string }[] = [
  { value: "fake_company", label: "Company or employer may be impersonated" },
  { value: "misleading_listing", label: "Misleading job details" },
  { value: "payment_request", label: "Requests payment to apply or interview" },
  { value: "personal_data", label: "Requests sensitive personal or financial data" },
  { value: "duplicate", label: "Duplicate listing" },
  { value: "other", label: "Other concern" },
];

export default function SuspiciousReportAction({ targetType, targetId }: { targetType: ReportTarget; targetId: string }) {
  const { user } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>("misleading_listing");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  if (user?.role !== "job_seeker") return user ? null : <Link to="/login" className="text-sm text-ink-soft dark:text-slate-400 underline">Sign in to report a concern</Link>;
  if (sent) return <p className="text-sm text-ink-soft dark:text-slate-400" role="status">Report sent for review. Thank you for helping keep JobBridge safe.</p>;
  return <div className="space-y-3">
    {!open ? <button type="button" className="btn-ghost min-h-9 px-3 text-sm" onClick={() => setOpen(true)}><Flag className="h-4 w-4" aria-hidden />Report a concern</button> : <form className="space-y-3 rounded-xl border border-line dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 text-ink dark:text-slate-100 shadow-sm" onSubmit={async (event) => {
      event.preventDefault(); setBusy(true);
      try { await createModerationReport({ targetType, targetId, reason, details: details.trim() || undefined }); setSent(true); toast.success("Report submitted for moderator review"); }
      catch (error) { toast.error(errorMessage(error)); }
      finally { setBusy(false); }
    }}>
      <div className="flex items-center justify-between gap-3"><h3 className="font-semibold text-ink dark:text-slate-100">Report {targetType === "job" ? "this job" : "this company"}</h3><button type="button" className="text-sm text-ink-soft dark:text-slate-400 underline" onClick={() => setOpen(false)}>Cancel</button></div>
      <label className="block text-sm font-medium text-ink dark:text-slate-200">Reason<select className="input mt-1" value={reason} onChange={(event) => setReason(event.target.value as ReportReason)}>{reasons.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <label className="block text-sm font-medium text-ink dark:text-slate-200">Details (optional)<textarea className="input mt-1" rows={3} maxLength={1000} value={details} onChange={(event) => setDetails(event.target.value)} placeholder="Share specific details that could help a moderator review this report." /></label>
      <p className="text-xs text-ink-soft dark:text-slate-400">Reports are reviewed by JobBridge moderators. A report does not automatically mark a company as fraudulent.</p>
      <button className="btn-primary" type="submit" disabled={busy}>{busy ? "Sending…" : "Submit report"}</button>
    </form>}
  </div>;
}

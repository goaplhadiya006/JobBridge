import { useState } from "react";
import { BadgeCheck, ExternalLink, FileDown, Flag, ShieldAlert } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { AdminPageFrame, Badge, ListShell, PageHeader, SelectFilter, shortDateTime } from "@/components/AdminBits";
import { useAdminList } from "@/hooks/useAdminList";
import { useToast } from "@/contexts/ToastContext";
import { errorMessage } from "@/services/api";
import { adminReports, adminVerifications, decideVerification, fetchVerificationDocument, reviewModerationReport, type ModerationReport, type VerificationQueueItem } from "@/services/moderationService";

type Tab = "verifications" | "reports";
const reasons: Record<string, string> = { fake_company: "Possible impersonation", misleading_listing: "Misleading job details", payment_request: "Payment request", personal_data: "Sensitive data request", duplicate: "Duplicate listing", other: "Other concern" };
const signalNotice = "Automated review signals are based on posting patterns only. They are not proof of wrongdoing.";
const actorLabel = (actor: string | { name?: string; role?: string } | undefined) => typeof actor === "object" ? actor?.name : undefined;

export default function ModerationQueue() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: Tab = searchParams.get("tab") === "reports" ? "reports" : "verifications";
  const [demoPreview, setDemoPreview] = useState(import.meta.env.DEV);
  const [verificationStatus, setVerificationStatus] = useState("");
  const [reportStatus, setReportStatus] = useState("");
  const [reportType, setReportType] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const verifications = useAdminList((p) => adminVerifications(p), { status: verificationStatus });
  const reports = useAdminList((p) => adminReports(p), { status: reportStatus, targetType: reportType });

  async function verificationAction(item: VerificationQueueItem, status: "approved" | "rejected") {
    setBusy(item._id);
    try { await decideVerification(item._id, status, notes[item._id]?.trim() || undefined); toast.success(`${item.company.name} verification ${status}`); verifications.reload(); }
    catch (error) { toast.error(errorMessage(error)); }
    finally { setBusy(""); }
  }
  async function downloadDocument(item: VerificationQueueItem) {
    setBusy(item._id);
    try { const blob = await fetchVerificationDocument(item._id); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = item.documentName; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
    catch (error) { toast.error(errorMessage(error)); }
    finally { setBusy(""); }
  }
  async function reportAction(item: ModerationReport, status: "in_review" | "actioned" | "dismissed") {
    if (status === "actioned" && !window.confirm("Take moderation action? This will block the reported job or company from public search.")) return;
    setBusy(item._id);
    try { await reviewModerationReport(item._id, status, notes[item._id]?.trim() || undefined); toast.success(status === "actioned" ? "Reported item blocked" : `Report marked ${status.replace("_", " ")}`); reports.reload(); }
    catch (error) { toast.error(errorMessage(error)); }
    finally { setBusy(""); }
  }

  return <AdminPageFrame pageName="moderation">
    <PageHeader title="Trust & safety" subtitle="Review company verification requests and suspicious job or company reports. Pattern signals help prioritize review; an admin makes every decision." />
    <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Moderation queues">
      <button role="tab" aria-selected={tab === "verifications"} className={tab === "verifications" ? "btn-primary" : "btn-ghost"} onClick={() => setSearchParams({ tab: "verifications" }, { replace: true })}><BadgeCheck className="h-4 w-4" aria-hidden />Company verification</button>
      <button role="tab" aria-selected={tab === "reports"} className={tab === "reports" ? "btn-primary" : "btn-ghost"} onClick={() => setSearchParams({ tab: "reports" }, { replace: true })}><Flag className="h-4 w-4" aria-hidden />Suspicious reports</button>
    </div>
    {import.meta.env.DEV && <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950"><p><strong>Demo preview {demoPreview ? "on" : "off"}.</strong> Sample examples are local only and cannot change real records.</p><button type="button" className="btn-ghost min-h-9" aria-pressed={demoPreview} onClick={() => setDemoPreview((enabled) => !enabled)}>{demoPreview ? "Hide demo data" : "Show demo data"}</button></div>}

    {tab === "verifications" ? <>
      <div className="mb-4 max-w-xs"><SelectFilter label="Verification status" value={verificationStatus} onChange={setVerificationStatus} options={[{ value: "", label: "All requests" }, { value: "pending", label: "Pending" }, { value: "approved", label: "Approved" }, { value: "rejected", label: "Rejected" }]} /></div>
      {import.meta.env.DEV && demoPreview && ( !verificationStatus || verificationStatus === "pending" || verificationStatus === "approved") && <section aria-label="Demo verification examples" className="mb-4 space-y-3">{(!verificationStatus || verificationStatus === "pending") && <article className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm"><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-bold">Northstar Analytics</h2><Badge tone="warn">pending</Badge><Badge tone="info">Demo</Badge></div><p className="mt-1 text-sm text-ink-soft">Submitted by Demo Recruiter (recruiter@example.com) · 20 Oct 2026, 4:00 pm</p><p className="mt-3 text-sm">Requesting verification for our company profile.</p><p className="mt-3 rounded-lg bg-paper p-3 text-sm text-ink-soft">Sample only — no private document is attached and review actions are disabled.</p></article>}{(!verificationStatus || verificationStatus === "approved") && <article className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm"><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-bold">BrightPath Health</h2><Badge tone="good">approved</Badge><Badge tone="info">Demo</Badge></div><p className="mt-1 text-sm text-ink-soft">Reviewed by Demo Admin · 16 Oct 2026</p><p className="mt-3 text-sm">Example of an approved verification and decision history.</p></article>}</section>}
      <ListShell state={verifications.state} error={verifications.error} count={verifications.items.length} onRetry={verifications.reload} empty={demoPreview ? "No live verification requests match these filters." : "No verification requests"} pagination={verifications.pagination} onPage={verifications.setPage}>
        <div className="space-y-4">{verifications.items.map((item) => <article key={item._id} className="rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5">
          <header className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-bold">{item.company?.name ?? "Company no longer available"}</h2><Badge tone={item.status === "pending" ? "warn" : item.status === "approved" ? "good" : "bad"}>{item.status}</Badge></div><p className="mt-1 text-sm text-ink-soft">Submitted by {item.submittedBy?.name} ({item.submittedBy?.email}) · {shortDateTime(item.createdAt)}</p></div>
            {item.company?.slug && <Link className="inline-flex items-center gap-1 text-sm text-bridge underline" to={`/companies/${item.company.slug}`} target="_blank">Public profile <ExternalLink className="h-3.5 w-3.5" aria-hidden /></Link>}
          </header>
          {item.requestNote && <p className="mt-3 whitespace-pre-line text-sm">{item.requestNote}</p>}
          <button type="button" className="btn-ghost mt-3 min-h-9" disabled={busy === item._id} onClick={() => void downloadDocument(item)}><FileDown className="h-4 w-4" aria-hidden />{busy === item._id ? "Loading document…" : `Download private PDF: ${item.documentName}`}</button>
          {item.reviewSignals.length > 0 && <aside className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><p className="flex items-center gap-2 font-semibold"><ShieldAlert className="h-4 w-4" aria-hidden />Review signals</p><ul className="mt-1 list-disc pl-5">{item.reviewSignals.map((signal) => <li key={signal}>{signal}</li>)}</ul><p className="mt-2 text-xs">{signalNotice}</p></aside>}
          <details className="mt-3 rounded-lg border border-line p-3"><summary className="cursor-pointer text-sm font-semibold">Verification decision history ({item.history.length})</summary><ol className="mt-2 space-y-1 text-xs text-ink-soft">{item.history.map((entry, index) => <li key={`${entry.changedAt}-${index}`}><span className="capitalize">{entry.status}</span> · {shortDateTime(entry.changedAt)}{actorLabel(entry.actor) ? ` · ${actorLabel(entry.actor)}` : ""}{entry.note ? ` · ${entry.note}` : ""}</li>)}</ol>{item.decisionNote && <p className="mt-2 text-sm"><strong>Latest note:</strong> {item.decisionNote}</p>}</details>
          {item.status === "pending" && <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto]"><label className="text-sm font-medium">Decision note (optional)<textarea className="input mt-1" rows={2} maxLength={1000} value={notes[item._id] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [item._id]: event.target.value }))} /></label><button className="btn-primary self-end" disabled={busy === item._id} onClick={() => void verificationAction(item, "approved")}>Approve & verify</button><button className="btn-ghost self-end text-red-700" disabled={busy === item._id} onClick={() => void verificationAction(item, "rejected")}>Reject</button></div>}
        </article>)}</div>
      </ListShell>
    </> : <>
      <div className="mb-4 grid gap-2 sm:grid-cols-2"><SelectFilter label="Report status" value={reportStatus} onChange={setReportStatus} options={[{ value: "", label: "All reports" }, { value: "pending", label: "Pending" }, { value: "in_review", label: "In review" }, { value: "actioned", label: "Actioned" }, { value: "dismissed", label: "Dismissed" }]} /><SelectFilter label="Reported item" value={reportType} onChange={setReportType} options={[{ value: "", label: "Jobs and companies" }, { value: "job", label: "Jobs" }, { value: "company", label: "Companies" }]} /></div>
      {import.meta.env.DEV && demoPreview && <section aria-label="Demo suspicious report examples" className="mb-4 space-y-3">{(!reportStatus || reportStatus === "pending") && (!reportType || reportType === "job") && <article className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm"><div className="flex flex-wrap items-center gap-2"><Badge tone="warn">pending</Badge><Badge tone="info">Demo</Badge><span className="text-xs text-ink-soft">21 Oct 2026</span></div><h2 className="mt-2 text-lg font-bold">Job: Remote Data Entry — Upfront Fee</h2><p className="text-sm text-ink-soft">Reason: Requests payment to apply or interview · Reported by Demo Candidate (candidate@example.com)</p><p className="mt-2 rounded-lg bg-paper p-3 text-sm">Sample report: the listing appears to ask applicants to pay a processing fee.</p><p className="mt-3 rounded-lg bg-paper p-3 text-sm text-ink-soft">Demo preview only — this is not a live report and no moderation action is available.</p></article>}{(!reportStatus || reportStatus === "in_review") && (!reportType || reportType === "company") && <article className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm"><div className="flex flex-wrap items-center gap-2"><Badge tone="info">in review</Badge><Badge tone="info">Demo</Badge><span className="text-xs text-ink-soft">19 Oct 2026</span></div><h2 className="mt-2 text-lg font-bold">Company: BrightPath Health</h2><p className="text-sm text-ink-soft">Reason: Possible impersonation · Reported by Demo Candidate</p><p className="mt-2 text-sm">Example of a report with moderator notes and review history.</p></article>}</section>}
      <ListShell state={reports.state} error={reports.error} count={reports.items.length} onRetry={reports.reload} empty={demoPreview ? "No live reports match these filters." : "No reports match these filters"} pagination={reports.pagination} onPage={reports.setPage}>
        <div className="space-y-4">{reports.items.map((item) => {
          const target = typeof item.target === "object" ? item.target : null;
          const targetName = item.targetType === "job" ? target?.title : target?.name;
          const targetLink = item.targetType === "job" && target?._id ? `/jobs/${target._id}` : item.targetType === "company" && target?.slug ? `/companies/${target.slug}` : undefined;
          return <article key={item._id} className="rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5"><header className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><Badge tone={item.status === "pending" ? "warn" : item.status === "actioned" ? "bad" : item.status === "dismissed" ? "neutral" : "info"}>{item.status.replace("_", " ")}</Badge><span className="text-xs text-ink-soft">{shortDateTime(item.createdAt)}</span></div>{targetLink && <Link to={targetLink} target="_blank" className="text-sm text-bridge underline">Open reported item</Link>}</header>
            <h2 className="mt-2 text-lg font-bold">{item.targetType === "job" ? "Job" : "Company"}: {targetName ?? "Item unavailable"}</h2><p className="text-sm text-ink-soft">Reason: {reasons[item.reason] ?? item.reason} · Reported by {item.reporter?.name} ({item.reporter?.email})</p>
            {item.details && <p className="mt-2 whitespace-pre-line rounded-lg bg-paper p-3 text-sm">{item.details}</p>}
            {item.reviewSignals.length > 0 && <aside className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><p className="font-semibold">Possible duplicate or pattern signals</p><ul className="mt-1 list-disc pl-5">{item.reviewSignals.map((signal) => <li key={signal}>{signal}</li>)}</ul><p className="mt-2 text-xs">{signalNotice}</p></aside>}
            <details className="mt-3 rounded-lg border border-line p-3"><summary className="cursor-pointer text-sm font-semibold">Review history ({item.history.length})</summary><ol className="mt-2 space-y-1 text-xs text-ink-soft">{item.history.map((entry, index) => <li key={`${entry.changedAt}-${index}`}><span className="capitalize">{entry.status.replace("_", " ")}</span> · {shortDateTime(entry.changedAt)}{actorLabel(entry.actor) ? ` · ${actorLabel(entry.actor)}` : ""}{entry.note ? ` · ${entry.note}` : ""}</li>)}</ol></details>
            {(item.status === "pending" || item.status === "in_review") && <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto]"><label className="text-sm font-medium">Moderator note<textarea className="input mt-1" rows={2} maxLength={1000} value={notes[item._id] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [item._id]: event.target.value }))} /></label><button className="btn-ghost self-end" disabled={busy === item._id} onClick={() => void reportAction(item, "in_review")}>Mark in review</button><button className="btn-ghost self-end" disabled={busy === item._id} onClick={() => void reportAction(item, "dismissed")}>Dismiss</button><button className="btn-primary self-end" disabled={busy === item._id} onClick={() => void reportAction(item, "actioned")}>Take action & hide</button></div>}
          </article>;
        })}</div>
      </ListShell>
    </>}
  </AdminPageFrame>;
}

import { useCallback, useEffect, useState } from "react";
import { BellRing, Check, Mail, Pencil, Pause, Play, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import Field from "@/components/Field";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { useToast } from "@/contexts/ToastContext";
import { errorMessage } from "@/services/api";
import { createJobAlertRequest, deleteJobAlertRequest, listJobAlertsRequest, updateJobAlertRequest, type JobAlert, type JobAlertInput } from "@/services/jobAlertService";
import { EXPERIENCE_LEVELS } from "@/utils/format";

type Form = {
  title: string; skills: string; location: string; workplaceType: JobAlertInput["workplaceType"];
  experienceLevel: string; employmentType: string; salaryMin: string; salaryMax: string;
  currency: string; period: "month" | "year"; frequency: "daily" | "weekly"; inAppEnabled: boolean; emailEnabled: boolean;
};
const fresh = (): Form => ({ title: "", skills: "", location: "", workplaceType: "any", experienceLevel: "", employmentType: "", salaryMin: "", salaryMax: "", currency: "INR", period: "year", frequency: "daily", inAppEnabled: true, emailEnabled: false });
const salaryText = (salary: JobAlert["salary"]) => salary ? `${salary.min ?? "Any"}–${salary.max ?? "Any"} ${salary.currency} / ${salary.period}` : "Any salary";

export default function JobAlerts() {
  const toast = useToast();
  const [alerts, setAlerts] = useState<JobAlert[]>([]);
  const [form, setForm] = useState<Form>(fresh);
  const [editing, setEditing] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setAlerts(await listJobAlertsRequest()); }
    catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value }));
  const beginEdit = (alert: JobAlert) => {
    setEditing(alert._id);
    setForm({ title: alert.title, skills: alert.skills.join(", "), location: alert.location, workplaceType: alert.workplaceType, experienceLevel: alert.experienceLevel, employmentType: alert.employmentType, salaryMin: alert.salary?.min === undefined ? "" : String(alert.salary.min), salaryMax: alert.salary?.max === undefined ? "" : String(alert.salary.max), currency: alert.salary?.currency ?? "INR", period: alert.salary?.period ?? "year", frequency: alert.frequency, inAppEnabled: alert.inAppEnabled, emailEnabled: alert.emailEnabled });
    document.getElementById("job-alert-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const cancelEdit = () => { setEditing(null); setForm(fresh()); };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const skills = [...new Set(form.skills.split(",").map((item) => item.trim()).filter(Boolean).map((item) => item.slice(0, 40)))].slice(0, 10);
    const salary = form.salaryMin || form.salaryMax ? { ...(form.salaryMin ? { min: Number(form.salaryMin) } : {}), ...(form.salaryMax ? { max: Number(form.salaryMax) } : {}), currency: form.currency.trim().toUpperCase(), period: form.period } : null;
    if (!form.title.trim() && !skills.length && !form.location.trim() && form.workplaceType === "any" && !form.experienceLevel && !form.employmentType && !salary) { toast.error("Add at least one matching filter."); return; }
    if (!form.inAppEnabled && !form.emailEnabled) { toast.error("Choose at least one delivery channel."); return; }
    if (salary && salary.max !== undefined && salary.min !== undefined && salary.max < salary.min) { toast.error("Maximum salary must be at least the minimum."); return; }
    setSaving(true);
    const payload: JobAlertInput = { title: form.title.trim(), skills, location: form.location.trim(), workplaceType: form.workplaceType, experienceLevel: form.experienceLevel, employmentType: form.employmentType, salary, frequency: form.frequency, inAppEnabled: form.inAppEnabled, emailEnabled: form.emailEnabled, status: "active" };
    try {
      if (editing) await updateJobAlertRequest(editing, payload); else await createJobAlertRequest(payload);
      toast.success(editing ? "Alert updated" : "Alert saved"); cancelEdit(); await load();
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setSaving(false); }
  };
  const toggle = async (alert: JobAlert) => {
    try { await updateJobAlertRequest(alert._id, { status: alert.status === "active" ? "paused" : "active" }); await load(); toast.success(alert.status === "active" ? "Alert paused" : "Alert resumed"); }
    catch (e) { toast.error(errorMessage(e)); }
  };
  const remove = async (alert: JobAlert) => {
    if (!window.confirm(`Delete the alert “${alert.title || alert.skills.join(", ") || alert.location}”?`)) return;
    try { await deleteJobAlertRequest(alert._id); if (editing === alert._id) cancelEdit(); await load(); toast.success("Alert deleted"); }
    catch (e) { toast.error(errorMessage(e)); }
  };
  const activeCount = alerts.filter((alert) => alert.status === "active").length;
  const emailDigestCount = alerts.filter((alert) => alert.emailEnabled && !alert.emailUnsubscribed).length;

  return <div className="candidate-tool candidate-tool--alerts space-y-5">
    <header className="candidate-tool__heading"><p className="candidate-tool__eyebrow">Stay in the loop</p><div className="flex items-center gap-2"><BellRing className="h-6 w-6 text-bridge" aria-hidden /><h1 className="text-2xl font-extrabold">Smart Job Alerts</h1></div><p className="mt-1 text-sm text-ink-soft">Choose the roles that fit. You’ll be notified when new listings match your filters.</p></header>
    {!loading && !error && <section className="candidate-alerts__summary" aria-label="Alert overview">
      <div><span><BellRing size={17} aria-hidden /></span><p><strong>{alerts.length}<small> / 10</small></strong><em>Saved alerts</em></p></div>
      <div><span><Check size={17} aria-hidden /></span><p><strong>{activeCount}</strong><em>Currently active</em></p></div>
      <div><span><Mail size={17} aria-hidden /></span><p><strong>{emailDigestCount}</strong><em>Email digests enabled</em></p></div>
    </section>}
    <form id="job-alert-form" onSubmit={submit} className="candidate-alerts__form space-y-4 rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5 lg:p-6">
        <div className="candidate-alerts__form-heading"><div><p className="candidate-tool__eyebrow">Match preferences</p><h2 className="font-bold">{editing ? "Edit alert" : "Create an alert"}</h2><p className="mt-1 text-xs text-ink-soft">Choose one or more filters. New listings are checked against these preferences.</p></div>{editing && <button className="btn-ghost" type="button" onClick={cancelEdit}>Cancel edit</button>}</div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Field label="Job title contains" htmlFor="alert-title"><input id="alert-title" className="input" maxLength={100} value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Frontend Developer" /></Field>
          <Field label="Skills (comma-separated)" htmlFor="alert-skills" hint="Any listed skill can match. Up to 10."><input id="alert-skills" className="input" value={form.skills} onChange={(e) => set("skills", e.target.value)} placeholder="React, TypeScript" /></Field>
          <Field label="Location contains" htmlFor="alert-location"><input id="alert-location" className="input" maxLength={100} value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="e.g. Ahmedabad" /></Field>
          <Field label="Work arrangement" htmlFor="alert-workplace"><select id="alert-workplace" className="input" value={form.workplaceType} onChange={(e) => set("workplaceType", e.target.value as Form["workplaceType"])}><option value="any">Any</option><option value="remote">Remote</option><option value="hybrid">Hybrid</option><option value="onsite">On-site</option></select></Field>
          <Field label="Experience" htmlFor="alert-exp"><select id="alert-exp" className="input" value={form.experienceLevel} onChange={(e) => set("experienceLevel", e.target.value)}><option value="">Any level</option>{EXPERIENCE_LEVELS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
          <Field label="Employment type" htmlFor="alert-type"><select id="alert-type" className="input" value={form.employmentType} onChange={(e) => set("employmentType", e.target.value)}><option value="">Any type</option><option value="full_time">Full-time</option><option value="part_time">Part-time</option><option value="contract">Contract</option><option value="internship">Internship</option></select></Field>
          <Field label="Email digest frequency" htmlFor="alert-frequency"><select id="alert-frequency" className="input" value={form.frequency} onChange={(e) => set("frequency", e.target.value as Form["frequency"])}><option value="daily">Daily</option><option value="weekly">Weekly</option></select></Field>
        </div>
        <div className="candidate-alerts__options grid gap-4 lg:grid-cols-2"><fieldset className="candidate-alerts__fieldset space-y-2 rounded-lg border border-line p-3"><legend className="px-1 text-sm font-semibold">Optional salary range</legend><div className="grid grid-cols-2 gap-3"><label className="text-xs font-medium">Minimum<input className="input mt-1" type="number" min="0" max="1000000000" value={form.salaryMin} onChange={(e) => set("salaryMin", e.target.value)} /></label><label className="text-xs font-medium">Maximum<input className="input mt-1" type="number" min="0" max="1000000000" value={form.salaryMax} onChange={(e) => set("salaryMax", e.target.value)} /></label><label className="text-xs font-medium">Currency<input className="input mt-1 uppercase" maxLength={3} value={form.currency} onChange={(e) => set("currency", e.target.value)} /></label><label className="text-xs font-medium">Pay period<select className="input mt-1" value={form.period} onChange={(e) => set("period", e.target.value as Form["period"])}><option value="year">Per year</option><option value="month">Per month</option></select></label></div><p className="text-xs text-ink-soft">Only jobs advertising a compatible currency and pay period match this filter.</p></fieldset>
        <fieldset className="candidate-alerts__fieldset candidate-alerts__delivery space-y-3 rounded-lg border border-line p-3"><legend className="px-1 text-sm font-semibold">Delivery preferences</legend><label className="candidate-alerts__channel"><input type="checkbox" checked={form.inAppEnabled} onChange={(e) => set("inAppEnabled", e.target.checked)} /><span className="candidate-alerts__channel-icon"><BellRing size={16} aria-hidden /></span><span><strong>In-app notifications</strong><small>Get a notification when a matching job is found.</small></span></label><label className="candidate-alerts__channel"><input type="checkbox" checked={form.emailEnabled} onChange={(e) => set("emailEnabled", e.target.checked)} /><span className="candidate-alerts__channel-icon"><Mail size={16} aria-hidden /></span><span><strong>Email digest</strong><small>Choose a daily or weekly email above.</small></span></label></fieldset></div>
        <div className="flex flex-wrap items-center gap-3"><button className="btn-primary min-w-40" disabled={saving || (!editing && alerts.length >= 10)} type="submit"><Plus className="mr-1 inline h-4 w-4" aria-hidden />{saving ? "Saving…" : editing ? "Save changes" : "Save alert"}</button>
        {alerts.length >= 10 && !editing && <p className="text-xs text-ink-soft">You have reached the 10-alert limit.</p>}
        </div>
    </form>
    <section aria-label="Your saved job alerts" className="candidate-alerts__saved space-y-3">
      <div className="candidate-alerts__saved-heading"><div><p className="candidate-tool__eyebrow">Your preferences</p><h2 className="text-lg font-bold">Saved alerts</h2></div>{!loading && !error && <span>{alerts.length} of 10</span>}</div>
      {loading && <p className="rounded-lg border border-line bg-white p-5 text-sm text-ink-soft" role="status">Loading your alerts…</p>}
      {error && <ErrorState message={error} onRetry={load} />}
      {!loading && !error && !alerts.length && <EmptyState title="No saved alerts yet">Set a few filters above and JobBridge will keep an eye out for matching new roles.</EmptyState>}
      {alerts.map((alert) => <article key={alert._id} className="candidate-alerts__card rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="candidate-alerts__card-icon"><SlidersHorizontal size={16} aria-hidden /></span><h3 className="font-bold">{alert.title || alert.skills.join(", ") || alert.location || "Custom job alert"}</h3><span className={`candidate-alerts__status ${alert.status === "active" ? "is-active" : "is-paused"}`}>{alert.status}</span></div>
          <div className="candidate-alerts__criteria mt-3">{[...alert.skills.map((skill) => `Skill: ${skill}`), alert.location && `Location: ${alert.location}`, alert.workplaceType !== "any" && alert.workplaceType, alert.experienceLevel, alert.employmentType?.replace(/_/g, " "), alert.salary && salaryText(alert.salary)].filter((criterion): criterion is string => Boolean(criterion)).map((criterion) => <span key={criterion}>{criterion}</span>)}</div>
          <p className="candidate-alerts__delivery-summary mt-3"><span><BellRing size={14} aria-hidden />{alert.inAppEnabled ? "In-app" : "Off"}</span>{alert.emailEnabled && <span><Mail size={14} aria-hidden />{alert.emailUnsubscribed ? "Email unsubscribed" : `${alert.frequency} email digest`}</span>}</p>
        </div><div className="candidate-alerts__actions flex shrink-0 gap-1"><button className="btn-ghost min-h-9 px-2" aria-label="Edit alert" onClick={() => beginEdit(alert)}><Pencil className="h-4 w-4" aria-hidden /></button><button className="btn-ghost min-h-9 px-2" aria-label={alert.status === "active" ? "Pause alert" : "Resume alert"} onClick={() => void toggle(alert)}>{alert.status === "active" ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}</button><button className="btn-ghost min-h-9 px-2 text-red-700" aria-label="Delete alert" onClick={() => void remove(alert)}><Trash2 className="h-4 w-4" aria-hidden /></button></div></div>
      </article>)}
    </section>
  </div>;
}

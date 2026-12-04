import { forwardRef, InputHTMLAttributes, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { BellRing, BriefcaseBusiness, CheckCircle2, Eye, EyeOff, KeyRound, LockKeyhole, Mail, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import Field from "@/components/Field";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { errorMessage } from "@/services/api";
import { changePasswordRequest } from "@/services/authService";
import { notificationPreferencesRequest, updateNotificationPreferencesRequest, type NotificationPreferences } from "@/services/applicationService";
import { changePasswordSchema } from "@/utils/validation";

type Form = z.infer<typeof changePasswordSchema>;
type PreferenceToggleProps = { icon: typeof BellRing; title: string; description: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void };
type PasswordInputProps = InputHTMLAttributes<HTMLInputElement> & { visible: boolean; onToggle: () => void };

const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(function PasswordInput({ visible, onToggle, className, ...props }, ref) {
  return <div className="admin-settings-password__input-wrap">
    <input {...props} ref={ref} type={visible ? "text" : "password"} className={`input pr-11 ${className ?? ""}`} />
    <button type="button" className="admin-settings-password__visibility" onClick={onToggle} aria-label={visible ? "Hide password" : "Show password"}>
      {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
    </button>
  </div>;
});

function PreferenceToggle({ icon: Icon, title, description, checked, disabled, onChange }: PreferenceToggleProps) {
  return <label className="group flex cursor-pointer items-start gap-3 rounded-xl border border-line/80 bg-white/80 p-3 transition hover:border-bridge/30 hover:bg-white sm:p-4">
    <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-bridge-tint/70 text-bridge transition group-hover:bg-bridge-tint"><Icon className="h-4 w-4" aria-hidden /></span>
    <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-ink">{title}</span><span className="mt-0.5 block text-xs leading-5 text-ink-soft">{description}</span></span>
    <input type="checkbox" className="mt-2 h-4 w-4 shrink-0 accent-bridge" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
  </label>;
}

export default function Settings({ authStyle = false }: { authStyle?: boolean }) {
  const { user, replaceToken } = useAuth();
  const toast = useToast();
  const [reminderPrefs, setReminderPrefs] = useState<NotificationPreferences>({ applicationRemindersInApp: true, applicationRemindersEmail: false, jobAlertsInApp: true, jobAlertsEmail: true });
  const [prefsLoading, setPrefsLoading] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  useEffect(() => {
    if (user?.role !== "job_seeker") return;
    void notificationPreferencesRequest().then(setReminderPrefs).catch((e) => toast.error(errorMessage(e)));
  }, [user?.role]);
  async function saveReminderPrefs(next: Partial<NotificationPreferences>) {
    setPrefsLoading(true);
    try { setReminderPrefs(await updateNotificationPreferencesRequest(next)); toast.success("Notification preferences saved"); }
    catch (e) { toast.error(errorMessage(e)); }
    finally { setPrefsLoading(false); }
  }
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(changePasswordSchema) });

  async function onSubmit(v: Form) {
    try {
      const { token } = await changePasswordRequest({ currentPassword: v.currentPassword, newPassword: v.newPassword });
      replaceToken(token); // other devices are signed out; this session continues
      reset();
      toast.success("Password changed");
    } catch (e) { toast.error(errorMessage(e)); }
  }

  if (authStyle) return <div className="admin-settings-auth">
    <section className="admin-settings-account-card" aria-labelledby="admin-account-heading">
      <span className="admin-settings-account-card__icon"><UserRound aria-hidden="true" /></span>
      <div><p>Signed in as administrator</p><h2 id="admin-account-heading">{user?.name ?? "Administrator"}</h2><span>{user?.email}</span></div>
      <span className="admin-settings-account-card__badge"><ShieldCheck aria-hidden="true" /> Admin account</span>
    </section>
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="admin-settings-password">
      <div className="admin-settings-password__intro">
        <span className="admin-settings-password__intro-icon"><KeyRound aria-hidden="true" /></span>
        <p className="admin-settings-password__eyebrow">Account security</p>
        <h2>Keep your account protected.</h2>
        <p className="admin-settings-password__description">Change your password regularly and choose one that is unique to JobBridge.</p>
        <ul><li><CheckCircle2 aria-hidden="true" />At least 8 characters</li><li><CheckCircle2 aria-hidden="true" />Include a letter, number and symbol</li><li><LockKeyhole aria-hidden="true" />Never share your password</li></ul>
      </div>
      <div className="admin-settings-password__form">
        <div className="admin-settings-password__heading"><h3>Change password</h3><p>Enter your current password, then choose a new one.</p></div>
        <Field label="Current password" htmlFor="cur" error={errors.currentPassword?.message}><PasswordInput id="cur" maxLength={72} autoComplete="current-password" visible={showCurrentPassword} onToggle={() => setShowCurrentPassword((v) => !v)} {...register("currentPassword")} /></Field>
        <div className="admin-settings-password__new-fields">
          <Field label="New password" htmlFor="new" error={errors.newPassword?.message} hint="8 characters with a letter, number and symbol."><PasswordInput id="new" maxLength={8} autoComplete="new-password" visible={showNewPassword} onToggle={() => setShowNewPassword((v) => !v)} {...register("newPassword")} /></Field>
          <Field label="Confirm new password" htmlFor="conf" error={errors.confirmPassword?.message}><PasswordInput id="conf" maxLength={8} autoComplete="new-password" visible={showConfirmPassword} onToggle={() => setShowConfirmPassword((v) => !v)} {...register("confirmPassword")} /></Field>
        </div>
        <div className="admin-settings-password__footer"><p><LockKeyhole aria-hidden="true" />Your password stays private.</p><button className="btn-primary" disabled={isSubmitting}>{isSubmitting ? "Saving..." : "Update password"}</button></div>
      </div>
    </form>
  </div>;

  return <div className="candidate-settings space-y-5 sm:space-y-6">
    <header className="relative isolate overflow-hidden rounded-2xl border border-white/90 bg-gradient-to-br from-white via-[#F5FBFB] to-bridge-tint/70 p-5 shadow-sm sm:p-6">
      <div className="pointer-events-none absolute -right-5 -top-10 -z-10 h-36 w-36 rounded-full border border-bridge/10 shadow-[inset_0_0_45px_rgba(14,124,134,.08)]" aria-hidden="true" />
      <p className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.2em] text-bridge"><Sparkles className="h-3.5 w-3.5" aria-hidden /> Your account</p>
      <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">Settings</h1>
      <p className="mt-1 max-w-xl text-sm leading-6 text-ink-soft">Manage your account security and choose how JobBridge keeps you up to date.</p>
    </header>

    <section className="settings-panel flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-white/90 p-4 sm:p-5" aria-labelledby="account-heading">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-bridge-tint text-bridge"><UserRound className="h-5 w-5" aria-hidden /></span>
      <div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-ink-soft">Account</p><h2 id="account-heading" className="mt-0.5 truncate font-bold">{user?.name}</h2><p className="truncate text-sm text-ink-soft">{user?.email}</p></div>
      <span className="inline-flex items-center gap-1.5 rounded-full bg-bridge-tint/65 px-3 py-1.5 text-xs font-bold text-bridge-dark"><ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Candidate account</span>
    </section>

    {user?.role === "job_seeker" && <div className="grid gap-4 xl:grid-cols-2">
      <section className="settings-panel space-y-4 rounded-2xl border border-line bg-white/90 p-4 sm:p-5" aria-labelledby="reminders-heading">
        <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-bridge-tint/70 text-bridge"><BellRing className="h-5 w-5" aria-hidden /></span><div><h2 id="reminders-heading" className="font-bold">Application reminders</h2><p className="mt-1 text-sm leading-5 text-ink-soft">Choose how your private application follow-up reminders reach you.</p></div></div>
        <div className="space-y-2"><PreferenceToggle icon={BellRing} title="In-app notifications" description="See follow-up reminders in your JobBridge account." checked={reminderPrefs.applicationRemindersInApp} disabled={prefsLoading} onChange={(checked) => void saveReminderPrefs({ ...reminderPrefs, applicationRemindersInApp: checked })} /><PreferenceToggle icon={Mail} title="Email reminders" description="Receive follow-up reminders at your account email." checked={reminderPrefs.applicationRemindersEmail} disabled={prefsLoading} onChange={(checked) => void saveReminderPrefs({ ...reminderPrefs, applicationRemindersEmail: checked })} /></div>
      </section>
      <section className="settings-panel space-y-4 rounded-2xl border border-line bg-white/90 p-4 sm:p-5" aria-labelledby="alerts-heading">
        <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-bridge-tint/70 text-bridge"><BriefcaseBusiness className="h-5 w-5" aria-hidden /></span><div><h2 id="alerts-heading" className="font-bold">Smart Job Alerts</h2><p className="mt-1 text-sm leading-5 text-ink-soft">Account-wide channel choices for your saved alerts. Email requires a verified address.</p></div></div>
        <div className="space-y-2"><PreferenceToggle icon={BellRing} title="In-app job alerts" description="Get matching job updates inside JobBridge." checked={reminderPrefs.jobAlertsInApp} disabled={prefsLoading} onChange={(checked) => void saveReminderPrefs({ ...reminderPrefs, jobAlertsInApp: checked })} /><PreferenceToggle icon={Mail} title="Email job alerts" description="Include saved job matches in email digests." checked={reminderPrefs.jobAlertsEmail} disabled={prefsLoading} onChange={(checked) => void saveReminderPrefs({ ...reminderPrefs, jobAlertsEmail: checked })} /></div>
        <Link className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-bridge hover:bg-bridge-tint/50 hover:underline" to="/dashboard/job-alerts">Manage my job alerts <span aria-hidden>→</span></Link>
      </section>
    </div>}

    <form onSubmit={handleSubmit(onSubmit)} noValidate className="settings-panel candidate-password-panel grid max-w-4xl gap-5 rounded-2xl border border-line bg-white/90 p-4 sm:grid-cols-[minmax(13rem,.8fr)_minmax(0,1.2fr)] sm:gap-6 sm:p-5">
      <div className="flex flex-col justify-center rounded-xl bg-gradient-to-br from-bridge-tint/70 to-white p-4 sm:p-5">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-bridge shadow-sm ring-1 ring-bridge/10"><KeyRound className="h-5 w-5" aria-hidden /></span>
        <p className="mt-4 text-[10px] font-extrabold uppercase tracking-[.16em] text-bridge">Account security</p>
        <h2 className="mt-1 text-lg font-extrabold">Change password</h2>
        <p className="mt-1 text-sm leading-5 text-ink-soft">Choose a password that is difficult to guess and unique to JobBridge.</p>
        <ul className="mt-4 space-y-2 border-t border-bridge/10 pt-3 text-xs text-ink-soft">
          <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-bridge" aria-hidden />At least 8 characters</li>
          <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-bridge" aria-hidden />Include a letter, number and symbol</li>
          <li className="flex items-center gap-2"><LockKeyhole className="h-4 w-4 shrink-0 text-bridge" aria-hidden />Avoid reusing another password</li>
        </ul>
      </div>
      <div className="flex min-w-0 flex-col justify-center gap-3 sm:py-1">
        <Field label="Current password" htmlFor="cur" error={errors.currentPassword?.message}><PasswordInput id="cur" maxLength={72} autoComplete="current-password" className="settings-password-input" visible={showCurrentPassword} onToggle={() => setShowCurrentPassword((v) => !v)} {...register("currentPassword")} /></Field>
        <Field label="New password" htmlFor="new" error={errors.newPassword?.message} hint="Use 8 characters with a letter, number and symbol."><PasswordInput id="new" maxLength={8} autoComplete="new-password" className="settings-password-input" visible={showNewPassword} onToggle={() => setShowNewPassword((v) => !v)} {...register("newPassword")} /></Field>
        <Field label="Confirm new password" htmlFor="conf" error={errors.confirmPassword?.message}><PasswordInput id="conf" maxLength={8} autoComplete="new-password" className="settings-password-input" visible={showConfirmPassword} onToggle={() => setShowConfirmPassword((v) => !v)} {...register("confirmPassword")} /></Field>
      <div className="flex justify-end border-t border-line/70 pt-3"><button className="btn-primary" disabled={isSubmitting}>{isSubmitting ? "Saving…" : "Update password"}</button></div>
      </div>
    </form>
  </div>;
}

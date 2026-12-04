import { useEffect, useRef, useState } from "react";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { BriefcaseBusiness, Camera, CheckCircle2, GraduationCap, Plus, Save, Sparkles, Trash2, UserRound } from "lucide-react";
import Field from "@/components/Field";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { errorMessage } from "@/services/api";
import { deleteProfilePhotoRequest, profilePhotoRequest, updateProfileRequest, uploadProfilePhotoRequest } from "@/services/authService";
import { formToPayload, profileCompleteness, userToForm } from "@/utils/profile";
import { JOB_TYPE_OPTIONS, ProfileForm, profileSchema } from "@/utils/validation";

export default function Profile() {
  type Section = "about" | "preferences" | "education" | "experience";
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [activeSection, setActiveSection] = useState<Section>("about");
  const [photoUrl, setPhotoUrl] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const { register, control, handleSubmit, reset, formState: { errors, isSubmitting, isDirty } } = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    defaultValues: userToForm(user!),
  });
  const edu = useFieldArray({ control, name: "education" });
  const exp = useFieldArray({ control, name: "experience" });
  const { checks, percent } = profileCompleteness(user!);

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    if (!user?.hasProfilePhoto) { setPhotoUrl(""); return; }
    profilePhotoRequest().then((blob) => {
      objectUrl = URL.createObjectURL(blob);
      if (active) setPhotoUrl(objectUrl);
      else URL.revokeObjectURL(objectUrl);
    }).catch(() => { if (active) setPhotoUrl(""); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [user?._id, user?.hasProfilePhoto]);

  async function changePhoto(file?: File) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { toast.error("Choose a JPG, PNG, or WebP image."); return; }
    if (file.size > 3 * 1024 * 1024) { toast.error("Choose an image smaller than 3 MB."); return; }
    setPhotoBusy(true);
    try {
      const updated = await uploadProfilePhotoRequest(file);
      setUser(updated);
      toast.success("Profile photo updated");
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setPhotoBusy(false); if (photoInput.current) photoInput.current.value = ""; }
  }

  async function removePhoto() {
    setPhotoBusy(true);
    try { setUser(await deleteProfilePhotoRequest()); toast.success("Profile photo removed"); }
    catch (e) { toast.error(errorMessage(e)); }
    finally { setPhotoBusy(false); }
  }

  const initials = user!.name.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase();

  async function onSubmit(v: ProfileForm) {
    try {
      const updated = await updateProfileRequest(formToPayload(v));
      setUser(updated);
      reset(userToForm(updated));
      toast.success("Profile saved");
    } catch (e) { toast.error(errorMessage(e)); }
  }

  const submitProfile = handleSubmit(onSubmit, (invalid) => {
    if (invalid.education) setActiveSection("education");
    else if (invalid.experience) setActiveSection("experience");
    else if (invalid.preferredLocations || invalid.preferredJobTypes) setActiveSection("preferences");
    else setActiveSection("about");
  });

  const box = "profile-section space-y-4 rounded-2xl border border-line bg-white p-4 sm:p-5";
  return (
    <form onSubmit={submitProfile} noValidate className="candidate-profile space-y-4 sm:space-y-5">
      <header className="profile-heading flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/90 bg-gradient-to-br from-white via-[#F5FBFB] to-bridge-tint/70 p-5 shadow-sm sm:p-6">
        <div className="profile-heading-main"><div className="profile-photo-wrap"><div className="profile-photo" role="img" aria-label={photoUrl ? `${user!.name}'s profile photo` : "Profile photo placeholder"}>{photoUrl ? <img src={photoUrl} alt="" /> : <span>{initials || <UserRound aria-hidden />}</span>}</div><input ref={photoInput} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose profile photo" onChange={(event) => void changePhoto(event.target.files?.[0])} /><div className="profile-photo-actions"><button type="button" className="profile-photo-button" onClick={() => photoInput.current?.click()} disabled={photoBusy}><Camera size={15} aria-hidden />{photoBusy ? "Updating…" : photoUrl ? "Change photo" : "Add photo"}</button>{photoUrl && <button type="button" className="profile-photo-remove" onClick={() => void removePhoto()} disabled={photoBusy}>Remove</button>}</div><p className="profile-photo-hint">JPG, PNG or WebP · max 3 MB</p></div><div className="min-w-0 flex-1"><p className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.18em] text-bridge"><Sparkles className="h-3.5 w-3.5" aria-hidden /> Candidate profile</p><h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">Build your professional profile</h1><p className="mt-1 max-w-2xl text-sm leading-6 text-ink-soft">Help employers understand your strengths, experience, and the kind of work you want.</p></div></div>
        <div className="profile-progress" role="img" aria-label={`Profile ${percent}% complete`} style={{ background: `conic-gradient(#0E7C86 ${percent}%, var(--progress-track) ${percent}% 100%)` }}><span><strong>{percent}%</strong><small>complete</small></span></div>
      </header>
      <div className="profile-checklist" role="list" aria-label="Profile completeness checklist">{checks.map((check) => <span role="listitem" key={check.label} className={check.done ? "is-complete" : ""}><CheckCircle2 className="h-4 w-4" aria-hidden />{check.label.replace(/^Add /, "")}</span>)}</div>

      <div className="profile-tabs" role="tablist" aria-label="Profile sections" onKeyDown={(event) => {
        if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const sections: Section[] = ["about", "preferences", "education", "experience"];
        const current = sections.indexOf(activeSection);
        const next = event.key === "Home" ? 0 : event.key === "End" ? sections.length - 1 : (current + (event.key === "ArrowRight" ? 1 : sections.length - 1)) % sections.length;
        setActiveSection(sections[next]);
        document.getElementById(`profile-tab-${sections[next]}`)?.focus();
      }}>
        {([
          ["about", "About you", UserRound, Boolean(errors.name || errors.phone || errors.location || errors.headline || errors.bio || errors.skills)],
          ["preferences", "Preferences", BriefcaseBusiness, Boolean(errors.preferredLocations || errors.preferredJobTypes)],
          ["education", "Education", GraduationCap, Boolean(errors.education)],
          ["experience", "Experience", BriefcaseBusiness, Boolean(errors.experience)],
        ] as const).map(([section, label, Icon, hasError]) => <button key={section} id={`profile-tab-${section}`} type="button" role="tab" aria-selected={activeSection === section} aria-controls={`profile-panel-${section}`} tabIndex={activeSection === section ? 0 : -1} className={`profile-tab ${activeSection === section ? "is-active" : ""}`} onClick={() => setActiveSection(section)}><Icon className="h-4 w-4" aria-hidden />{label}{hasError && <span className="profile-tab-error" aria-label="Contains errors" />}</button>)}
      </div>
      <div className="profile-panels">
      <section id="profile-panel-about" role="tabpanel" aria-labelledby="profile-tab-about" hidden={activeSection !== "about"}>
      <fieldset className={box}>
        <legend className="profile-legend px-1 font-bold"><span><UserRound className="h-4 w-4" aria-hidden /></span>About you</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="name" error={errors.name?.message}><input id="name" className="input" {...register("name")} /></Field>
          <Field label="Phone" htmlFor="phone" error={errors.phone?.message}><input id="phone" type="tel" className="input" {...register("phone")} /></Field>
          <Field label="Location" htmlFor="location" error={errors.location?.message}><input id="location" className="input" {...register("location")} /></Field>
          <Field label="Headline" htmlFor="headline" error={errors.headline?.message} hint="For example: Final-year BCA student focused on backend development">
            <input id="headline" className="input" {...register("headline")} />
          </Field>
        </div>
        <Field label="Bio" htmlFor="bio" error={errors.bio?.message}><textarea id="bio" rows={4} className="input" {...register("bio")} /></Field>
        <Field label="Skills" htmlFor="skills" error={errors.skills?.message} hint="Separate with commas: Python, MongoDB, React">
          <input id="skills" className="input" {...register("skills")} />
        </Field>
      </fieldset>
      </section>

      <section id="profile-panel-preferences" role="tabpanel" aria-labelledby="profile-tab-preferences" hidden={activeSection !== "preferences"}>
      <fieldset className={box}>
        <legend className="profile-legend px-1 font-bold"><span><BriefcaseBusiness className="h-4 w-4" aria-hidden /></span>Job preferences</legend>
        <div className="flex flex-wrap gap-4">
          {JOB_TYPE_OPTIONS.map((o) => (
            <label key={o.value} className="flex items-center gap-2 text-sm">
              <input type="checkbox" value={o.value} {...register("preferredJobTypes")} /> {o.label}
            </label>
          ))}
        </div>
        <Field label="Preferred locations" htmlFor="prefLoc" error={errors.preferredLocations?.message} hint="Separate with commas: Ahmedabad, Remote">
          <input id="prefLoc" className="input" {...register("preferredLocations")} />
        </Field>
      </fieldset>
      </section>

      <section id="profile-panel-education" role="tabpanel" aria-labelledby="profile-tab-education" hidden={activeSection !== "education"}>
      <fieldset className={box}>
        <legend className="profile-legend px-1 font-bold"><span><GraduationCap className="h-4 w-4" aria-hidden /></span>Education</legend>
        {edu.fields.length === 0 && <p className="text-sm text-ink-soft">No education added yet.</p>}
        {edu.fields.map((f, i) => (
          <div key={f.id} className="grid gap-3 rounded-md border border-line p-3 sm:grid-cols-2">
            <Field label="Institution" htmlFor={`edu-i-${i}`} error={errors.education?.[i]?.institution?.message}><input id={`edu-i-${i}`} className="input" {...register(`education.${i}.institution`)} /></Field>
            <Field label="Degree" htmlFor={`edu-d-${i}`}><input id={`edu-d-${i}`} className="input" {...register(`education.${i}.degree`)} /></Field>
            <Field label="Field of study" htmlFor={`edu-f-${i}`}><input id={`edu-f-${i}`} className="input" {...register(`education.${i}.fieldOfStudy`)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Start year" htmlFor={`edu-s-${i}`} error={errors.education?.[i]?.startYear?.message}><input id={`edu-s-${i}`} inputMode="numeric" className="input" {...register(`education.${i}.startYear`)} /></Field>
              <Field label="End year" htmlFor={`edu-e-${i}`} error={errors.education?.[i]?.endYear?.message}><input id={`edu-e-${i}`} inputMode="numeric" className="input" {...register(`education.${i}.endYear`)} /></Field>
            </div>
            <button type="button" className="btn-ghost justify-self-start" onClick={() => edu.remove(i)}><Trash2 className="h-4 w-4" aria-hidden /> Remove</button>
          </div>
        ))}
        <button type="button" className="btn-ghost" onClick={() => edu.append({ institution: "", degree: "", fieldOfStudy: "", startYear: "", endYear: "" })}>
          <Plus className="h-4 w-4" aria-hidden /> Add education
        </button>
      </fieldset>
      </section>

      <section id="profile-panel-experience" role="tabpanel" aria-labelledby="profile-tab-experience" hidden={activeSection !== "experience"}>
      <fieldset className={box}>
        <legend className="profile-legend px-1 font-bold"><span><BriefcaseBusiness className="h-4 w-4" aria-hidden /></span>Experience</legend>
        {exp.fields.length === 0 && <p className="text-sm text-ink-soft">No experience added yet. Internships and projects count too.</p>}
        {exp.fields.map((f, i) => (
          <div key={f.id} className="grid gap-3 rounded-md border border-line p-3 sm:grid-cols-2">
            <Field label="Company" htmlFor={`exp-c-${i}`} error={errors.experience?.[i]?.company?.message}><input id={`exp-c-${i}`} className="input" {...register(`experience.${i}.company`)} /></Field>
            <Field label="Title" htmlFor={`exp-t-${i}`} error={errors.experience?.[i]?.title?.message}><input id={`exp-t-${i}`} className="input" {...register(`experience.${i}.title`)} /></Field>
            <Field label="Start" htmlFor={`exp-s-${i}`} error={errors.experience?.[i]?.startDate?.message}><input id={`exp-s-${i}`} type="month" className="input" {...register(`experience.${i}.startDate`)} /></Field>
            <Field label="End" htmlFor={`exp-e-${i}`} hint="Leave empty if this is your current role"><input id={`exp-e-${i}`} type="month" className="input" {...register(`experience.${i}.endDate`)} /></Field>
            <div className="sm:col-span-2">
              <Field label="What you did" htmlFor={`exp-x-${i}`} error={errors.experience?.[i]?.description?.message}><textarea id={`exp-x-${i}`} rows={3} className="input" {...register(`experience.${i}.description`)} /></Field>
            </div>
            <button type="button" className="btn-ghost justify-self-start" onClick={() => exp.remove(i)}><Trash2 className="h-4 w-4" aria-hidden /> Remove</button>
          </div>
        ))}
        <button type="button" className="btn-ghost" onClick={() => exp.append({ company: "", title: "", startDate: "", endDate: "", description: "" })}>
          <Plus className="h-4 w-4" aria-hidden /> Add experience
        </button>
      </fieldset>
      </section>
      </div>

      <div className="profile-savebar flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white/90 p-3 sm:p-4"><p className="text-sm text-ink-soft">{isDirty ? "You have unsaved changes." : "Your profile is up to date."}</p><button className="btn-primary min-w-36" disabled={isSubmitting || !isDirty}><Save className="h-4 w-4" aria-hidden />{isSubmitting ? "Saving..." : "Save profile"}</button></div>
    </form>
  );
}

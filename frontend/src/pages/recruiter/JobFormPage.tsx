import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate, useParams } from "react-router-dom";
import Field from "@/components/Field";
import { ErrorState } from "@/components/StateMessage";
import { useToast } from "@/contexts/ToastContext";
import { errorMessage } from "@/services/api";
import { createJobRequest, getJobRequest, myCompanyRequest, updateJobRequest } from "@/services/jobService";
import type { Job } from "@/types";
import { EDUCATION_LEVELS, EXPERIENCE_LEVELS, JOB_CATEGORIES, splitSkills } from "@/utils/format";
import { JobForm, jobFormSchema } from "@/utils/validation";

const defaults: JobForm = {
  title: "", type: "full_time", category: "Other", location: "", workplaceType: "onsite", description: "", requirements: "", skills: "",
  experienceLevel: "fresher", minExperienceYears: "0", educationLevel: "any", salaryMin: "", salaryMax: "", salaryPeriod: "year", openings: "1", deadline: "",
};

function optionValue<T extends string>(value: string, options: readonly T[], fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
}

const toForm = (j: Job): JobForm => ({
  title: j.title, type: j.type, category: optionValue(j.category, JOB_CATEGORIES, "Other"), location: j.location, workplaceType: j.workplaceType ?? (j.isRemote ? "remote" : "onsite"), description: j.description,
  requirements: j.requirements ?? "", skills: j.skills.join(", "), experienceLevel: optionValue(j.experienceLevel, EXPERIENCE_LEVELS.map((level) => level.value), "fresher"), minExperienceYears: String(j.minExperienceYears),
  educationLevel: optionValue(j.educationLevel, EDUCATION_LEVELS.map((level) => level.value), "any"), salaryMin: j.salary?.min !== undefined ? String(j.salary.min) : "", salaryMax: j.salary?.max !== undefined ? String(j.salary.max) : "",
  salaryPeriod: j.salary?.period ?? "year", openings: String(j.openings), deadline: j.deadline ? j.deadline.slice(0, 10) : "",
});

function toPayload(v: JobForm, status: "draft" | "published") {
  const hasSalary = v.salaryMin || v.salaryMax;
  return {
    title: v.title, type: v.type, category: v.category, location: v.location, workplaceType: v.workplaceType, isRemote: v.workplaceType === "remote", description: v.description,
    requirements: v.requirements, skills: splitSkills(v.skills), experienceLevel: v.experienceLevel, minExperienceYears: Number(v.minExperienceYears || 0),
    educationLevel: v.educationLevel, openings: Number(v.openings), deadline: v.deadline ? new Date(`${v.deadline}T23:59:59`).toISOString() : undefined,
    salary: hasSalary ? { min: v.salaryMin ? Number(v.salaryMin) : undefined, max: v.salaryMax ? Number(v.salaryMax) : undefined, currency: "INR", period: v.salaryPeriod } : undefined,
    status,
  };
}

export default function JobFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const [state, setState] = useState<"loading" | "ready" | "error" | "no-company">("loading");
  const [error, setError] = useState("");
  const [currentStatus, setCurrentStatus] = useState<Job["status"]>("draft");
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<JobForm>({ resolver: zodResolver(jobFormSchema), defaultValues: defaults });

  useEffect(() => {
    (async () => {
      try {
        if (editing) { const j = await getJobRequest(id!); reset(toForm(j)); setCurrentStatus(j.status); setState("ready"); }
        else setState((await myCompanyRequest()) ? "ready" : "no-company");
      } catch (e) { setError(errorMessage(e)); setState("error"); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const save = (status: "draft" | "published") => handleSubmit(async (v) => {
    try {
      const payload = toPayload(v, status);
      if (editing) await updateJobRequest(id!, payload); else await createJobRequest(payload);
      toast.success(status === "published" ? "Job published" : "Draft saved");
      navigate("/recruiter/jobs");
    } catch (e) { toast.error(errorMessage(e)); }
  });

  if (state === "loading") return <p className="text-sm text-ink-soft">Loading…</p>;
  if (state === "error") return <ErrorState message={error} />;
  if (state === "no-company") return <div className="rounded-lg border border-line bg-white p-6"><p>Create your company profile before posting a job.</p><Link to="/recruiter/profile" className="btn-primary mt-4">Create company profile</Link></div>;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">{editing ? "Edit job" : "Post a job or internship"}</h1>
      <form onSubmit={save("draft")} noValidate className="w-full max-w-4xl space-y-4 rounded-xl border border-line bg-white p-4 shadow-sm sm:p-6">
        <Field label="Title" htmlFor="title" error={errors.title?.message}><input id="title" className="input" {...register("title")} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type" htmlFor="type" error={errors.type?.message}><select id="type" className="input" {...register("type")}><option value="full_time">Full-time</option><option value="part_time">Part-time</option><option value="contract">Contract</option><option value="internship">Internship</option></select></Field>
          <Field label="Category" htmlFor="category" error={errors.category?.message}><select id="category" className="input" {...register("category")}>{JOB_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Location" htmlFor="loc" error={errors.location?.message}><input id="loc" className="input" {...register("location")} /></Field>
          <Field label="Work arrangement" htmlFor="workplace"><select id="workplace" className="input" {...register("workplaceType")}><option value="onsite">On-site</option><option value="hybrid">Hybrid</option><option value="remote">Remote</option></select></Field>
        </div>
        <Field label="Description" htmlFor="desc" error={errors.description?.message}><textarea id="desc" rows={7} className="input" {...register("description")} /></Field>
        <Field label="Requirements" htmlFor="req" error={errors.requirements?.message}><textarea id="req" rows={4} className="input" {...register("requirements")} /></Field>
        <Field label="Required skills" htmlFor="skills" error={errors.skills?.message} hint="Comma separated, e.g. Python, Pandas, MongoDB. These drive AI matching later."><input id="skills" className="input" {...register("skills")} /></Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Experience level" htmlFor="exp" error={errors.experienceLevel?.message}><select id="exp" className="input" {...register("experienceLevel")}>{EXPERIENCE_LEVELS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</select></Field>
          <Field label="Minimum years" htmlFor="yrs" error={errors.minExperienceYears?.message}><input id="yrs" inputMode="numeric" className="input" {...register("minExperienceYears")} /></Field>
          <Field label="Education" htmlFor="edu" error={errors.educationLevel?.message}><select id="edu" className="input" {...register("educationLevel")}>{EDUCATION_LEVELS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</select></Field>
          <Field label="Pay minimum (INR)" htmlFor="smin" error={errors.salaryMin?.message}><input id="smin" inputMode="numeric" className="input" {...register("salaryMin")} /></Field>
          <Field label="Pay maximum (INR)" htmlFor="smax" error={errors.salaryMax?.message}><input id="smax" inputMode="numeric" className="input" {...register("salaryMax")} /></Field>
          <Field label="Pay period" htmlFor="per"><select id="per" className="input" {...register("salaryPeriod")}><option value="year">Per year</option><option value="month">Per month</option></select></Field>
          <Field label="Openings" htmlFor="open" error={errors.openings?.message}><input id="open" inputMode="numeric" className="input" {...register("openings")} /></Field>
          <Field label="Apply by" htmlFor="dl"><input id="dl" type="date" className="input" {...register("deadline")} /></Field>
        </div>
        <div className="flex flex-wrap gap-3 pt-2">
          <button type="button" className="btn-primary" disabled={isSubmitting} onClick={save("published")}>{editing && currentStatus === "published" ? "Save changes" : "Publish"}</button>
          {!(editing && currentStatus === "published") && <button type="button" className="btn-ghost" disabled={isSubmitting} onClick={save("draft")}>Save as draft</button>}
          <Link to="/recruiter/jobs" className="btn-ghost">Cancel</Link>
        </div>
      </form>
    </div>
  );
}

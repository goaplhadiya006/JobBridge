import { useEffect, useState } from "react";
import { BadgeCheck, FileUp } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link } from "react-router-dom";
import Field from "@/components/Field";
import { ErrorState } from "@/components/StateMessage";
import { useToast } from "@/contexts/ToastContext";
import { errorMessage } from "@/services/api";
import { createCompanyRequest, myCompanyRequest, updateCompanyRequest } from "@/services/jobService";
import type { Company } from "@/types";
import { COMPANY_SIZES } from "@/utils/format";
import { CompanyForm, companyFormSchema } from "@/utils/validation";
import { myVerificationRequest, submitVerificationRequest, type CompanyVerificationRequest } from "@/services/moderationService";

const empty: CompanyForm = { name: "", industry: "", size: "", location: "", website: "", logoUrl: "", description: "" };
const companySizeOptions = ["", ...COMPANY_SIZES] as const;
const companySize = (size?: string): CompanyForm["size"] => companySizeOptions.find((option) => option === size) ?? "";

export default function CompanyProfile() {
  const toast = useToast();
  const [company, setCompany] = useState<Company | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [verification, setVerification] = useState<CompanyVerificationRequest | null>(null);
  const [verificationFile, setVerificationFile] = useState<File | null>(null);
  const [verificationNote, setVerificationNote] = useState("");
  const [verificationBusy, setVerificationBusy] = useState(false);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<CompanyForm>({ resolver: zodResolver(companyFormSchema), defaultValues: empty });

  const fill = (c: Company) => reset({ name: c.name, industry: c.industry ?? "", size: companySize(c.size), location: c.location ?? "", website: c.website ?? "", logoUrl: c.logoUrl ?? "", description: c.description ?? "" });
  useEffect(() => {
    myCompanyRequest().then((c) => { setCompany(c); if (c) fill(c); setState("ready"); }).catch((e) => { setError(errorMessage(e)); setState("error"); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!company?._id) return;
    let active = true;
    myVerificationRequest().then((request) => { if (active) setVerification(request); }).catch(() => { if (active) setVerification(null); });
    return () => { active = false; };
  }, [company?._id]);

  async function onSubmit(v: CompanyForm) {
    const payload = { name: v.name, industry: v.industry, location: v.location, website: v.website, logoUrl: v.logoUrl, description: v.description, size: v.size || undefined };
    try {
      const saved = company ? await updateCompanyRequest(payload) : await createCompanyRequest(payload);
      setCompany(saved); fill(saved);
      toast.success(company ? "Company profile saved" : "Company created. You can post jobs now.");
    } catch (e) { toast.error(errorMessage(e)); }
  }

  async function onVerificationSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!verificationFile) { toast.error("Choose a company PDF document first."); return; }
    if (!verificationFile.name.toLowerCase().endsWith(".pdf") || (verificationFile.type && verificationFile.type !== "application/pdf")) { toast.error("Upload a valid PDF company document."); return; }
    if (verificationFile.size > 3 * 1024 * 1024) { toast.error("The PDF must be 3 MB or smaller."); return; }
    setVerificationBusy(true);
    try {
      const saved = await submitVerificationRequest(verificationFile, verificationNote.trim());
      setVerification(saved); setVerificationFile(null); setVerificationNote("");
      const input = document.getElementById("verification-document") as HTMLInputElement | null;
      if (input) input.value = "";
      toast.success("Company verification submitted for admin review");
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setVerificationBusy(false); }
  }

  if (state === "loading") return <p className="text-sm text-ink-soft">Loading…</p>;
  if (state === "error") return <ErrorState message={error} />;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Company profile</h1>
      {!company && <p className="text-sm text-ink-soft">Create your company profile before posting jobs.</p>}
      {company && <p className="text-sm">Public page: <Link className="text-bridge hover:underline" to={`/companies/${company.slug}`}>/companies/{company.slug}</Link></p>}
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="w-full max-w-3xl space-y-4 rounded-xl border border-line bg-white p-4 shadow-sm sm:p-6">
        <Field label="Company name" htmlFor="name" error={errors.name?.message}><input id="name" className="input" {...register("name")} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Industry" htmlFor="industry" error={errors.industry?.message}><input id="industry" className="input" {...register("industry")} /></Field>
          <Field label="Company size" htmlFor="size"><select id="size" className="input" {...register("size")}><option value="">Not specified</option>{COMPANY_SIZES.map((s) => <option key={s}>{s}</option>)}</select></Field>
          <Field label="Location" htmlFor="location" error={errors.location?.message}><input id="location" className="input" {...register("location")} /></Field>
          <Field label="Website" htmlFor="website" error={errors.website?.message}><input id="website" className="input" placeholder="https://" {...register("website")} /></Field>
        </div>
        <Field label="Logo URL" htmlFor="logo" error={errors.logoUrl?.message} hint="Optional link to a hosted logo image."><input id="logo" className="input" placeholder="https://" {...register("logoUrl")} /></Field>
        <Field label="About the company" htmlFor="desc" error={errors.description?.message}><textarea id="desc" rows={5} className="input" {...register("description")} /></Field>
        <button className="btn-primary" disabled={isSubmitting}>{isSubmitting ? "Saving…" : company ? "Save changes" : "Create company"}</button>
      </form>
      {company && <section className="w-full max-w-3xl space-y-4 rounded-xl border border-line bg-white p-4 shadow-sm sm:p-6" aria-labelledby="verification-heading">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="verification-heading" className="text-lg font-bold">Company verification</h2>{company.isVerified && <span className="inline-flex items-center gap-1 rounded-full bg-bridge-tint px-2.5 py-1 text-xs font-semibold text-bridge-dark"><BadgeCheck className="h-4 w-4" aria-hidden />Admin verified</span>}{verification && !company.isVerified && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${verification.status === "pending" ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-800"}`}>{verification.status}</span>}</div>
        <p className="text-sm text-ink-soft">Submit a company registration or business document as a PDF. Only you and authorized JobBridge admins can access it; it is never shown on your public company page.</p>
        {verification?.decisionNote && <p className="rounded-lg bg-paper p-3 text-sm"><strong>Admin note:</strong> {verification.decisionNote}</p>}
        {verification && <div className="text-sm text-ink-soft"><p>Submitted document: {verification.documentName}</p><h3 className="mt-3 font-semibold text-ink">Request history</h3><ol className="mt-1 space-y-1">{verification.history.map((item, index) => <li key={`${item.changedAt}-${index}`} className="capitalize">{item.status} · {new Date(item.changedAt).toLocaleString()}{typeof item.actor === "object" && item.actor.name ? ` · ${item.actor.name}` : ""}{item.note ? ` · ${item.note}` : ""}</li>)}</ol></div>}
        {!company.isVerified && verification?.status !== "pending" && <form onSubmit={onVerificationSubmit} className="space-y-3 border-t border-line pt-4">
          <label className="block text-sm font-medium" htmlFor="verification-document">Company document (PDF, up to 3 MB)<input id="verification-document" type="file" accept="application/pdf,.pdf" className="input mt-1 file:mr-3 file:rounded file:border-0 file:bg-paper file:px-3 file:py-1" onChange={(event) => { const file = event.target.files?.[0] ?? null; setVerificationFile(file); if (file && (!file.name.toLowerCase().endsWith(".pdf") || (file.type && file.type !== "application/pdf"))) toast.error("Choose a PDF file."); else if (file && file.size > 3 * 1024 * 1024) toast.error("The PDF must be 3 MB or smaller."); }} /></label>
          <label className="block text-sm font-medium" htmlFor="verification-note">Message for reviewer (optional)<textarea id="verification-note" className="input mt-1" rows={3} maxLength={1000} value={verificationNote} onChange={(event) => setVerificationNote(event.target.value)} /></label>
          <button type="submit" className="btn-primary" disabled={verificationBusy}><FileUp className="h-4 w-4" aria-hidden />{verificationBusy ? "Submitting…" : "Submit for verification"}</button>
        </form>}
      </section>}
    </div>
  );
}

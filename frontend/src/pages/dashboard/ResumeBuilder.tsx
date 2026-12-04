import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, Download, FilePlus2, Loader2, Plus, Printer, Sparkles, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { errorMessage } from "@/services/api";
import {
  blankBuilderContent, createBuilderVersion, deleteBuilderVersion, getBuilderPrintDocument, getBuilderVersion,
  improveBuilderText, listBuilderVersions, updateBuilderVersion,
  type BuilderContent, type BuilderInput, type BuilderSection, type BuilderTemplate, type BuilderVersion,
} from "@/services/resumeBuilderService";

const sectionNames: Record<BuilderSection, string> = { summary: "Summary", skills: "Skills", experience: "Experience", education: "Education", projects: "Projects", certifications: "Certifications" };
const allSections: BuilderSection[] = ["summary", "skills", "experience", "education", "projects", "certifications"];
const makeId = () => crypto.randomUUID();
const fieldClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus-visible:border-teal-700 focus-visible:ring-2 focus-visible:ring-teal-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus-visible:ring-teal-900/40";
const labelClass = "block text-sm font-medium text-slate-700 dark:text-slate-200";
const buttonClass = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-50";
const secondaryClass = "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700";
type RewriteDraft = { rewrite: string; notes: string[]; targetKey: string };

function Preview({ template, content, order }: { template: BuilderTemplate; content: BuilderContent; order: BuilderSection[] }) {
  const sections = {
    summary: content.summary && <section className="mt-5"><h3>Professional summary</h3><p className="whitespace-pre-wrap">{content.summary}</p></section>,
    skills: content.skills.length > 0 && <section className="mt-5"><h3>Skills</h3><p>{content.skills.join(" · ")}</p></section>,
    experience: content.experience.length > 0 && <section className="mt-5"><h3>Experience</h3>{content.experience.map((entry) => <article key={entry.id} className="mt-3"><div className="flex flex-wrap justify-between gap-2"><strong>{entry.title}</strong><span>{[entry.startDate, entry.endDate].filter(Boolean).join(" – ")}</span></div><div>{entry.company}{entry.location ? ` · ${entry.location}` : ""}</div><ul className="list-disc pl-5">{entry.bullets.filter(Boolean).map((bullet, i) => <li key={`${entry.id}-${i}`}>{bullet}</li>)}</ul></article>)}</section>,
    education: content.education.length > 0 && <section className="mt-5"><h3>Education</h3>{content.education.map((entry) => <article key={entry.id} className="mt-3"><div className="flex flex-wrap justify-between gap-2"><strong>{[entry.degree, entry.field].filter(Boolean).join(" · ")}</strong><span>{[entry.startDate, entry.endDate].filter(Boolean).join(" – ")}</span></div><div>{entry.institution}</div>{entry.details && <p>{entry.details}</p>}</article>)}</section>,
    projects: content.projects.length > 0 && <section className="mt-5"><h3>Projects</h3>{content.projects.map((entry) => <article key={entry.id} className="mt-3"><div className="flex flex-wrap justify-between gap-2"><strong>{entry.name}</strong>{entry.link && <span>{entry.link}</span>}</div>{entry.technologies && <div>{entry.technologies}</div>}<ul className="list-disc pl-5">{entry.bullets.filter(Boolean).map((bullet, i) => <li key={`${entry.id}-${i}`}>{bullet}</li>)}</ul></article>)}</section>,
    certifications: content.certifications.length > 0 && <section className="mt-5"><h3>Certifications</h3>{content.certifications.map((entry) => <article key={entry.id} className="mt-3"><div className="flex flex-wrap justify-between gap-2"><strong>{entry.name}</strong><span>{entry.date}</span></div><div>{entry.issuer}</div></article>)}</section>,
  } satisfies Record<BuilderSection, React.ReactNode>;
  return <article className={`resume-preview resume-${template} mx-auto min-h-[680px] w-full max-w-[720px] bg-white p-7 text-[13px] leading-relaxed text-slate-700 shadow-xl sm:p-10`}>
    <header className="border-b-2 border-teal-700 pb-4"><h2 className="text-2xl font-bold leading-tight text-slate-900">{content.contact.fullName || "Your name"}</h2><p className="mt-1 text-xs text-slate-600">{[content.contact.email, content.contact.phone, content.contact.location, content.contact.linkedin, content.contact.website].filter(Boolean).join(" · ") || "Contact details"}</p></header>
    {order.map((section) => <div key={section}>{sections[section]}</div>)}
    <style>{`.resume-preview h3{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;border-bottom:1px solid #cbd5e1;padding-bottom:3px;color:#145d69}.resume-preview p{margin-top:5px}.resume-preview article{break-inside:avoid}.resume-minimal{font-family:Georgia,serif}.resume-minimal h3{color:#263746}.resume-modern{border-top:5px solid #0f7f89}.resume-classic{font-family:Arial,sans-serif}`}</style>
  </article>;
}

export default function ResumeBuilder() {
  const { user } = useAuth();
  const [versions, setVersions] = useState<BuilderVersion[]>([]);
  const [version, setVersion] = useState<BuilderVersion | null>(null);
  const [name, setName] = useState("My resume");
  const [content, setContent] = useState<BuilderContent>(blankBuilderContent());
  const [original, setOriginal] = useState<BuilderContent>(blankBuilderContent());
  const [template, setTemplate] = useState<BuilderTemplate>("classic");
  const [order, setOrder] = useState<BuilderSection[]>(allSections);
  const [skillsText, setSkillsText] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rewrite, setRewrite] = useState<RewriteDraft | null>(null);
  const [aiLoading, setAiLoading] = useState("");
  const [exporting, setExporting] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [editorSection, setEditorSection] = useState<BuilderSection>("summary");
  const [showOriginal, setShowOriginal] = useState(false);

  const refreshList = useCallback(async (preferredId?: string) => {
    const items = await listBuilderVersions();
    setVersions(items as BuilderVersion[]);
    const target = preferredId ? items.find((item) => item._id === preferredId) : items[0];
    if (target) await openVersion(target._id);
    else setVersion(null);
  }, []);
  const openVersion = useCallback(async (id: string) => {
    setLoading(true); setError(""); setNotice(""); setRewrite(null);
    try {
      const current = await getBuilderVersion(id);
      setVersion(current); setName(current.name); setContent(current.content); setOriginal(current.originalContent);
      setTemplate(current.template); setOrder(current.sectionOrder); setSkillsText(current.content.skills.join(", ")); setShowOriginal(false);
    } catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { refreshList().catch((e) => setError(errorMessage(e))).finally(() => setLoading(false)); }, [refreshList]);

  const createVersion = async () => {
    setSaving(true); setError("");
    const seed = blankBuilderContent();
    if (user) {
      seed.contact = { ...seed.contact, fullName: user.name ?? "", email: user.email ?? "", phone: user.phone ?? "", location: user.location ?? "" };
      seed.skills = user.skills ?? [];
      seed.education = (user.education ?? []).map((item) => ({ id: makeId(), institution: item.institution ?? "", degree: item.degree ?? "", field: item.fieldOfStudy ?? "", startDate: item.startYear ? String(item.startYear) : "", endDate: item.endYear ? String(item.endYear) : "", details: "" }));
      seed.experience = (user.experience ?? []).map((item) => ({ id: makeId(), company: item.company, title: item.title, location: "", startDate: item.startDate, endDate: item.endDate ?? "", bullets: item.description ? [item.description] : [] }));
    }
    try {
      let nextName = 1;
      while (versions.some((item) => item.name === `Resume ${nextName}`)) nextName += 1;
      const created = await createBuilderVersion({ name: `Resume ${nextName}`, template: "classic", sectionOrder: allSections, content: seed });
      await refreshList(created._id); setNotice("Resume version created. Your profile details were copied so you can edit them here.");
    } catch (e) { setError(errorMessage(e)); }
    finally { setSaving(false); }
  };

  const save = async (event?: FormEvent): Promise<BuilderVersion | null> => {
    event?.preventDefault();
    if (!version) return null;
    setSaving(true); setError(""); setNotice("");
    const input: BuilderInput = { name: name.trim(), template, sectionOrder: order, content: { ...content, skills: [...new Set(skillsText.split(",").map((x) => x.trim()).filter(Boolean))] } };
    if (!input.name) { setError("Give this resume version a name."); setSaving(false); return null; }
    try {
      const saved = await updateBuilderVersion(version._id, input);
      setVersion(saved); setContent(saved.content); setOriginal(saved.originalContent);
      setSkillsText(saved.content.skills.join(", ")); setVersions((items) => [saved, ...items.filter((v) => v._id !== saved._id)]); setNotice("Resume saved.");
      return saved;
    } catch (e) { setError(errorMessage(e)); return null; }
    finally { setSaving(false); }
  };

  const removeVersion = async () => {
    if (!version || !window.confirm(`Delete “${version.name}” permanently?`)) return;
    try { await deleteBuilderVersion(version._id); setVersion(null); await refreshList(); setNotice("Resume version deleted."); }
    catch (e) { setError(errorMessage(e)); }
  };

  const improve = async (text: string, targetKey: string) => {
    if (!version) return;
    setAiLoading(targetKey); setError(""); setRewrite(null);
    try { const suggestion = await improveBuilderText(version._id, text, jobDescription); setRewrite({ ...suggestion, targetKey }); }
    catch (e) { setError(errorMessage(e)); }
    finally { setAiLoading(""); }
  };
  const applyRewrite = () => {
    if (!rewrite || !window.confirm("Apply this AI wording to your editable draft? Your saved original content will remain available.")) return;
    const [kind, itemId, indexText] = rewrite.targetKey.split(":");
    if (kind === "summary") setContent((c) => ({ ...c, summary: rewrite.rewrite }));
    else if (kind === "experience") setContent((c) => ({ ...c, experience: c.experience.map((item) => item.id === itemId ? { ...item, bullets: item.bullets.map((b, i) => i === Number(indexText) ? rewrite.rewrite : b) } : item) }));
    else if (kind === "project") setContent((c) => ({ ...c, projects: c.projects.map((item) => item.id === itemId ? { ...item, bullets: item.bullets.map((b, i) => i === Number(indexText) ? rewrite.rewrite : b) } : item) }));
    setRewrite(null); setNotice("Suggestion applied to the unsaved draft. Save when ready.");
  };

  const exportPdf = async () => {
    if (!version) return;
    const popup = window.open("about:blank", "_blank");
    if (!popup) { setError("Allow pop-ups for this site to print or save your resume as a PDF."); return; }
    setExporting(true); setError("");
    try {
      const saved = await save();
      if (!saved) throw new Error("Save your changes before exporting.");
      const html = await getBuilderPrintDocument(saved._id);
      popup.opener = null;
      popup.document.open(); popup.document.write(html); popup.document.close();
      window.setTimeout(() => { popup.focus(); popup.print(); }, 250);
    } catch (e) { popup.close(); setError(`PDF export could not start. ${errorMessage(e)}`); }
    finally { setExporting(false); }
  };

  const downloadPdf = async () => {
    if (!version) return;
    setDownloadingPdf(true); setError(""); setNotice("");
    try {
      const { createResumePdf, resumePdfFilename } = await import("@/utils/resumePdf");
      const draftContent = { ...content, skills: [...new Set(skillsText.split(",").map((skill) => skill.trim()).filter(Boolean))] };
      const pdf = createResumePdf({ name, template, content: draftContent, sectionOrder: order });
      // Generate and start the browser download synchronously from the click so popup/download protections do not interfere.
      pdf.save(resumePdfFilename(name));
      const saved = await save();
      if (saved) setNotice("PDF downloaded and resume version saved.");
      else setNotice("PDF downloaded. Your latest edits were not saved; save the version before leaving this page.");
    } catch (e) { setError(`PDF download failed. ${errorMessage(e)}`); }
    finally { setDownloadingPdf(false); }
  };

  const setContact = (key: keyof BuilderContent["contact"], value: string) => setContent((c) => ({ ...c, contact: { ...c.contact, [key]: value } }));
  const addItem = (section: "education" | "experience" | "projects" | "certifications") => setContent((c) => ({ ...c, [section]: [...c[section], section === "education" ? { id: makeId(), institution: "", degree: "", field: "", startDate: "", endDate: "", details: "" } : section === "experience" ? { id: makeId(), company: "", title: "", location: "", startDate: "", endDate: "", bullets: [""] } : section === "projects" ? { id: makeId(), name: "", technologies: "", link: "", bullets: [""] } : { id: makeId(), name: "", issuer: "", date: "", link: "" }] } as BuilderContent));
  const updateEntry = (section: "education" | "experience" | "projects" | "certifications", id: string, key: string, value: string) => setContent((c) => ({ ...c, [section]: c[section].map((item) => item.id === id ? { ...item, [key]: value } : item) } as BuilderContent));
  const removeEntry = (section: "education" | "experience" | "projects" | "certifications", id: string) => setContent((c) => ({ ...c, [section]: c[section].filter((item) => item.id !== id) } as BuilderContent));
  const updateBullet = (section: "experience" | "projects", id: string, index: number, value: string) => setContent((c) => ({ ...c, [section]: c[section].map((item) => item.id === id ? { ...item, bullets: item.bullets.map((bullet, i) => i === index ? value : bullet) } : item) } as BuilderContent));

  const editor = useMemo(() => {
    const textField = (title: string, value: string, onChange: (value: string) => void, multiline = false, maxLength?: number) => <label className={labelClass}>{title}{multiline ? <textarea className={fieldClass} rows={4} maxLength={maxLength} value={value} onChange={(e) => onChange(e.target.value)} /> : <input className={fieldClass} maxLength={maxLength} value={value} onChange={(e) => onChange(e.target.value)} />}</label>;
    const bulletEditor = (section: "experience" | "projects", id: string, bullets: string[]) => <div className="mt-3 space-y-3"><span className={labelClass}>Highlights</span>{bullets.map((bullet, index) => <div key={`${id}-${index}`} className="rounded-lg border border-slate-200 dark:border-slate-700/80 p-3">{textField(`Bullet ${index + 1}`, bullet, (value) => updateBullet(section, id, index, value), true, 700)}<div className="mt-2 flex flex-wrap gap-2"><button type="button" className={secondaryClass} disabled={!version || Boolean(aiLoading)} onClick={() => improve(bullet, `${section === "experience" ? "experience" : "project"}:${id}:${index}`)}><Sparkles size={15} />{aiLoading === `${section === "experience" ? "experience" : "project"}:${id}:${index}` ? "Working…" : "Improve wording"}</button><button type="button" className={secondaryClass} onClick={() => updateBullet(section, id, index, "")}><Trash2 size={15} />Clear bullet</button></div></div>)}<button type="button" className={secondaryClass} onClick={() => setContent((c) => ({ ...c, [section]: c[section].map((item) => item.id === id ? { ...item, bullets: [...item.bullets, ""] } : item) } as BuilderContent))}><Plus size={15} />Add bullet</button></div>;
    if (editorSection === "summary") return <div className="space-y-4">{textField("Professional summary", content.summary, (summary) => setContent((c) => ({ ...c, summary })), true, 2400)}<button type="button" className={secondaryClass} disabled={!content.summary.trim() || !version || Boolean(aiLoading)} onClick={() => improve(content.summary, "summary")}><Sparkles size={15} />{aiLoading === "summary" ? "Working…" : "Improve summary"}</button></div>;
    if (editorSection === "skills") return <div className="space-y-2">{textField("Skills (comma separated)", skillsText, setSkillsText, true, 5000)}<p className="text-xs text-slate-500 dark:text-slate-400">Separate each skill with a comma. No skill is added automatically.</p></div>;
    if (editorSection === "education") return <div className="space-y-4">{content.education.map((item) => <div key={item.id} className="rounded-xl border border-slate-200 dark:border-slate-700/80 p-4"><div className="grid gap-3 sm:grid-cols-2">{textField("School / institution", item.institution, (v) => updateEntry("education", item.id, "institution", v))}{textField("Degree", item.degree, (v) => updateEntry("education", item.id, "degree", v))}{textField("Field of study", item.field, (v) => updateEntry("education", item.id, "field", v))}{textField("Start date", item.startDate, (v) => updateEntry("education", item.id, "startDate", v))}{textField("End date", item.endDate, (v) => updateEntry("education", item.id, "endDate", v))}</div><div className="mt-3">{textField("Details", item.details, (v) => updateEntry("education", item.id, "details", v), true, 1200)}</div><button type="button" className={`${secondaryClass} mt-3`} onClick={() => removeEntry("education", item.id)}><Trash2 size={15} />Remove education</button></div>)}<button type="button" className={secondaryClass} onClick={() => addItem("education")}><Plus size={15} />Add education</button></div>;
    if (editorSection === "experience") return <div className="space-y-4">{content.experience.map((item) => <div key={item.id} className="rounded-xl border border-slate-200 dark:border-slate-700/80 p-4"><div className="grid gap-3 sm:grid-cols-2">{textField("Job title", item.title, (v) => updateEntry("experience", item.id, "title", v))}{textField("Company", item.company, (v) => updateEntry("experience", item.id, "company", v))}{textField("Location", item.location, (v) => updateEntry("experience", item.id, "location", v))}{textField("Start date", item.startDate, (v) => updateEntry("experience", item.id, "startDate", v))}{textField("End date", item.endDate, (v) => updateEntry("experience", item.id, "endDate", v))}</div>{bulletEditor("experience", item.id, item.bullets)}<button type="button" className={`${secondaryClass} mt-3`} onClick={() => removeEntry("experience", item.id)}><Trash2 size={15} />Remove experience</button></div>)}<button type="button" className={secondaryClass} onClick={() => addItem("experience")}><Plus size={15} />Add experience</button></div>;
    if (editorSection === "projects") return <div className="space-y-4">{content.projects.map((item) => <div key={item.id} className="rounded-xl border border-slate-200 dark:border-slate-700/80 p-4"><div className="grid gap-3 sm:grid-cols-2">{textField("Project name", item.name, (v) => updateEntry("projects", item.id, "name", v))}{textField("Technologies", item.technologies, (v) => updateEntry("projects", item.id, "technologies", v))}{textField("Project URL (optional)", item.link, (v) => updateEntry("projects", item.id, "link", v))}</div>{bulletEditor("projects", item.id, item.bullets)}<button type="button" className={`${secondaryClass} mt-3`} onClick={() => removeEntry("projects", item.id)}><Trash2 size={15} />Remove project</button></div>)}<button type="button" className={secondaryClass} onClick={() => addItem("projects")}><Plus size={15} />Add project</button></div>;
    return <div className="space-y-4">{content.certifications.map((item) => <div key={item.id} className="rounded-xl border border-slate-200 dark:border-slate-700/80 p-4"><div className="grid gap-3 sm:grid-cols-2">{textField("Certification", item.name, (v) => updateEntry("certifications", item.id, "name", v))}{textField("Issuer", item.issuer, (v) => updateEntry("certifications", item.id, "issuer", v))}{textField("Date", item.date, (v) => updateEntry("certifications", item.id, "date", v))}{textField("Credential URL (optional)", item.link, (v) => updateEntry("certifications", item.id, "link", v))}</div><button type="button" className={`${secondaryClass} mt-3`} onClick={() => removeEntry("certifications", item.id)}><Trash2 size={15} />Remove certification</button></div>)}<button type="button" className={secondaryClass} onClick={() => addItem("certifications")}><Plus size={15} />Add certification</button></div>;
  }, [editorSection, content, skillsText, version, aiLoading, jobDescription]);

  if (loading && !version && versions.length === 0) return <div role="status" className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-8 text-sm text-slate-600 dark:text-slate-300"><Loader2 className="mr-2 inline animate-spin" size={16} />Loading your private resume versions…</div>;
  return <div className="candidate-tool candidate-tool--builder space-y-5">
    <header className="candidate-tool__heading flex flex-wrap items-start justify-between gap-3"><div><p className="candidate-tool__eyebrow">Create with confidence</p><h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">AI resume builder</h1><p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-300">Build private, ATS-friendly versions. AI suggestions use only selected text and are never saved until you approve and save.</p></div><button className={buttonClass} type="button" onClick={createVersion} disabled={saving || versions.length >= 20}><FilePlus2 size={17} />New version</button></header>
    {error && <div role="alert" className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-sm text-red-800 dark:text-red-300">{error}</div>}{notice && <div role="status" className="rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50 dark:bg-teal-950/40 p-3 text-sm text-teal-900 dark:text-teal-200">{notice}</div>}
    {versions.length > 0 && <div className="candidate-builder__versionbar flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-3"><div className="candidate-builder__version-icon"><FilePlus2 size={18} aria-hidden /></div><label className="text-sm font-semibold text-slate-700 dark:text-slate-200" htmlFor="resume-version">Resume version</label><select id="resume-version" className="min-h-10 min-w-48 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100" value={version?._id ?? ""} onChange={(e) => void openVersion(e.target.value)}>{versions.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select><span className="candidate-builder__count text-slate-500 dark:text-slate-400">{versions.length} {versions.length === 1 ? "version" : "versions"}</span><button type="submit" form="resume-builder-form" className={buttonClass} disabled={!version || saving}>{saving ? <Loader2 className="animate-spin" size={16} /> : <Check size={16} />}{saving ? "Saving…" : "Save"}</button>{version && <button type="button" className={secondaryClass} onClick={removeVersion}><Trash2 size={15} />Delete</button>}</div>}
    {!version ? <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/90 p-8 text-center"><h2 className="font-semibold text-slate-900 dark:text-slate-100">Start your first resume</h2><p className="mt-2 text-sm text-slate-600 dark:text-slate-400">Your resume builder content is private and separate from uploaded resumes.</p><button className={`${buttonClass} mt-4`} type="button" onClick={createVersion} disabled={saving}><Plus size={16} />Create resume</button></div> : <>
      <form id="resume-builder-form" onSubmit={save} className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(340px,.9fr)]">
        <div className="min-w-0 space-y-4">
          <section className="candidate-builder__details rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 shadow-sm sm:p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="candidate-tool__eyebrow">Your content</p><h2 className="font-semibold text-slate-900 dark:text-slate-100">Resume details</h2></div><div className="flex flex-wrap gap-2"><button type="button" className={secondaryClass} onClick={() => setShowOriginal((v) => !v)}>{showOriginal ? "Edit current" : "View preserved original"}</button><button className={buttonClass} type="submit" disabled={saving}>{saving ? <Loader2 className="animate-spin" size={16} /> : <Check size={16} />}{saving ? "Saving…" : "Save version"}</button></div></div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className={labelClass}>Version name<input className={fieldClass} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label><label className={labelClass}>Template<select className={fieldClass} value={template} onChange={(e) => setTemplate(e.target.value as BuilderTemplate)}><option value="classic">Classic</option><option value="minimal">Minimal</option><option value="modern">Modern</option></select></label></div>
            <details className="candidate-builder__contact mt-4"><summary>Contact details <span>Personal details are included only in your private resume export.</span></summary><div className="mt-3 grid gap-3 sm:grid-cols-2">{(["fullName", "email", "phone", "location", "linkedin", "website"] as const).map((key) => <label key={key} className={labelClass}>{({ fullName: "Full name", email: "Email", phone: "Phone", location: "Location", linkedin: "LinkedIn URL", website: "Website URL" })[key]}<input className={fieldClass} value={(showOriginal ? original : content).contact[key]} onChange={(e) => setContact(key, e.target.value)} disabled={showOriginal} maxLength={key === "email" ? 254 : 300} type={key === "email" ? "email" : "text"} /></label>)}</div></details>
          </section>

          <section className="candidate-builder__editor rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 shadow-sm sm:p-5"><div><p className="candidate-tool__eyebrow">Organize your story</p><h2 className="font-semibold text-slate-900 dark:text-slate-100">Sections and order</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Select a section to edit it. Use the arrows to change its position in your resume.</p></div><div className="candidate-builder__sections mt-4" role="group" aria-label="Resume sections and order">{order.map((section, index) => <div key={section} className={`candidate-builder__section-tab ${editorSection === section ? "is-active" : ""}`}><button type="button" aria-pressed={editorSection === section} onClick={() => setEditorSection(section)} className="px-2 py-1 text-sm font-semibold">{sectionNames[section]}</button><button type="button" aria-label={`Move ${sectionNames[section]} up`} disabled={index === 0} onClick={() => setOrder((items) => { const next = [...items]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return next; })} className="rounded p-1 text-slate-500 disabled:opacity-30"><ArrowUp size={14} /></button><button type="button" aria-label={`Move ${sectionNames[section]} down`} disabled={index === order.length - 1} onClick={() => setOrder((items) => { const next = [...items]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; return next; })} className="rounded p-1 text-slate-500 disabled:opacity-30"><ArrowDown size={14} /></button></div>)}</div>
            <h3 className="mt-5 text-base font-semibold text-slate-900 dark:text-slate-100">{sectionNames[editorSection]}</h3>{showOriginal ? <div className="mt-3 rounded-lg bg-slate-50 dark:bg-slate-800 p-4 text-sm text-slate-700 dark:text-slate-200"><p className="whitespace-pre-wrap">{editorSection === "summary" ? original.summary : editorSection === "skills" ? original.skills.join(", ") : `${original[editorSection].length} original ${sectionNames[editorSection].toLowerCase()} entries`}</p><p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Original content is read-only. Switch back to edit your current version.</p></div> : <div className="mt-3">{editor}</div>}
          </section>

          <details className="candidate-builder__tailoring rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 shadow-sm sm:p-5"><summary><span>Tailor to a job description</span><small>Optional · only used for AI wording suggestions</small></summary><div className="mt-3"><label className={labelClass}>Job description<textarea className={fieldClass} rows={4} maxLength={6000} placeholder="Paste the relevant job description. Avoid including confidential information." value={jobDescription} onChange={(e) => setJobDescription(e.target.value)} /></label><p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Only the selected summary or bullet and this job description are sent to the configured AI provider. Contact details and other resume sections are not sent.</p></div></details>
          {rewrite && <section className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 p-4" aria-live="polite"><h3 className="font-semibold text-slate-900 dark:text-amber-200">AI wording suggestion — review before applying</h3><p className="mt-2 whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-200">{rewrite.rewrite}</p>{rewrite.notes.map((note) => <p key={note} className="mt-2 text-sm text-amber-900 dark:text-amber-300">{note}</p>)}<div className="mt-3 flex flex-wrap gap-2"><button type="button" className={buttonClass} onClick={applyRewrite}>Apply suggestion…</button><button type="button" className={secondaryClass} onClick={() => setRewrite(null)}>Dismiss</button></div></section>}
        </div>
        <aside className="candidate-builder__preview min-w-0 space-y-3 xl:sticky xl:top-4 xl:self-start"><div className="candidate-builder__previewbar flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-3"><div className="flex items-center gap-3"><span className="candidate-builder__preview-icon"><FilePlus2 size={18} aria-hidden /></span><div><h2 className="font-semibold text-slate-900 dark:text-slate-100">Live preview</h2><p className="text-xs text-slate-500 dark:text-slate-400">Private to your account · {template} template</p></div></div><div className="flex flex-wrap gap-2"><button type="button" className={secondaryClass} onClick={downloadPdf} disabled={downloadingPdf || exporting || saving}><Download size={16} />{downloadingPdf ? "Generating…" : "Download PDF"}</button><button type="button" className={secondaryClass} onClick={exportPdf} disabled={exporting || downloadingPdf || saving}><Printer size={16} />{exporting ? "Preparing…" : "Print / Save PDF"}</button></div></div><Preview template={template} content={showOriginal ? original : { ...content, skills: [...new Set(skillsText.split(",").map((x) => x.trim()).filter(Boolean))] }} order={order} /><p className="candidate-builder__privacy rounded-lg p-3 text-xs text-slate-600 dark:text-slate-400">Your preview stays private. Download PDF saves a file directly to your device; Print / Save PDF opens your browser dialog.</p></aside>
      </form>
    </>}
  </div>;
}

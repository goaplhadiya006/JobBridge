import { FormEvent, useEffect, useRef, useState } from "react";
import { Download, Plus, Tags } from "lucide-react";
import { AdminFilterBar, AdminPageFrame, Badge, DataTable, ListShell, PageHeader, SearchBox, SelectFilter } from "@/components/AdminBits";
import ConfirmDialog from "@/components/ConfirmDialog";
import Field from "@/components/Field";
import { useToast } from "@/contexts/ToastContext";
import { useAdminList, useDebounced } from "@/hooks/useAdminList";
import { errorMessage } from "@/services/api";
import { createSkillRequest, deleteSkillRequest, exportSkillsRequest, skillsRequest, updateSkillRequest } from "@/services/adminService";
import type { AdminSkill } from "@/types";
import { splitSkills } from "@/utils/format";

function SkillDialog({ skill, onClose, onSaved }: { skill: AdminSkill | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [aliases, setAliases] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = skill !== null;

  useEffect(() => { // fresh values whenever the dialog is opened
    if (skill) { setName(skill.name); setCategory(skill.category); setAliases(skill.aliases.join(", ")); setError(""); }
  }, [skill]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const data = { name: name.trim(), category: category.trim() || "Other", aliases: splitSkills(aliases) };
      if (skill?._id) await updateSkillRequest(skill._id, data);
      else await createSkillRequest({ ...data, isActive: true });
      toast.success(skill?._id ? "Skill updated" : "Skill added");
      onSaved(); onClose();
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="sk-title" className="w-[calc(100%-2rem)] max-w-lg overflow-hidden rounded-2xl border border-line p-0 shadow-2xl backdrop:bg-slate-950/40">
      <form onSubmit={submit} noValidate className="space-y-5 p-6 sm:p-7">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-bridge-tint text-bridge-dark"><Tags size={20} aria-hidden /></span>
          <div><h2 id="sk-title" className="text-xl font-extrabold tracking-tight">{skill?._id ? "Edit skill" : "Add a skill"}</h2><p className="mt-1 text-sm text-ink-soft">Add a searchable skill to the catalogue used across JobBridge.</p></div>
        </div>
        {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <Field label="Skill name" htmlFor="sk-name" hint="Use the name people commonly search for."><input id="sk-name" className="input" value={name} maxLength={60} onChange={(e) => { setName(e.target.value); setError(""); }} placeholder="e.g. React, Project Management" autoFocus required /></Field>
        <Field label="Category" htmlFor="sk-cat" hint="Enter an existing category or add a new one.">
          <input id="sk-cat" className="input" value={category} maxLength={60} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Technology" />
        </Field>
        <Field label="Aliases" htmlFor="sk-alias" hint="Optional alternate names, separated by commas (for example: nodejs, node)."><input id="sk-alias" className="input" value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="Alternate names or spellings" /></Field>
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn-primary min-w-32 justify-center" disabled={busy || !name.trim()}>{busy ? "Saving..." : skill?._id ? "Save changes" : "Add skill"}</button>
        </div>
      </form>
    </dialog>
  );
}

export default function AdminSkills() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [active, setActive] = useState<"" | "true" | "false">("");
  const [editing, setEditing] = useState<AdminSkill | null>(null);
  const [toDelete, setToDelete] = useState<AdminSkill | null>(null);
  const [busy, setBusy] = useState(false);
  const search = useDebounced(q);
  const list = useAdminList((p) => skillsRequest(p), { q: search, category, active });
  const categories = list.data?.categories ?? [];

  const blank = (): AdminSkill => ({ _id: "", name: "", category: category || "Other", aliases: [], isActive: true, createdAt: "" });

  async function toggle(s: AdminSkill) {
    try { await updateSkillRequest(s._id, { isActive: !s.isActive }); toast.success(s.isActive ? `${s.name} deactivated` : `${s.name} activated`); list.reload(); }
    catch (e) { toast.error(errorMessage(e)); }
  }
  async function remove() {
    if (!toDelete) return;
    setBusy(true);
    try { await deleteSkillRequest(toDelete._id); toast.success(`${toDelete.name} deleted`); setToDelete(null); list.reload(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }
  async function exportFile() {
    try {
      const data = await exportSkillsRequest();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url; a.download = "skills.custom.json"; a.click();
      URL.revokeObjectURL(url);
    } catch (e) { toast.error(errorMessage(e)); }
  }

  return (
    <AdminPageFrame pageName="skills">
      <PageHeader title="Skills" subtitle="The portal's skill catalogue. Analytics uses it to tell known skills from new ones.">
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={exportFile}><Download className="h-4 w-4" aria-hidden /> Export for ML</button>
          <button className="btn-primary" onClick={() => setEditing(blank())}><Plus className="h-4 w-4" aria-hidden /> Add skill</button>
        </div>
      </PageHeader>
      <AdminFilterBar>
        <SearchBox value={q} onChange={setQ} label="Search skills" placeholder="Search by name or alias" />
        <SelectFilter label="Category" value={category} onChange={setCategory} options={[{ value: "", label: "All categories" }, ...categories.map((c) => ({ value: c.category, label: `${c.category} (${c.count})` }))]} />
        <SelectFilter label="Status" value={active} onChange={setActive} options={[{ value: "", label: "Active and inactive" }, { value: "true", label: "Active" }, { value: "false", label: "Inactive" }]} />
      </AdminFilterBar>
      <ListShell state={list.state} error={list.error} count={list.items.length} onRetry={list.reload}
        empty={q || category || active ? "No skills match these filters" : "The catalogue is empty. Add a skill, or run npm run seed-skills in backend/ to load the ML service's list."} pagination={list.pagination} onPage={list.setPage}>
        <DataTable caption="Skills" head={["Skill", "Category", "Aliases", "Status", "Actions"]}>
          {list.items.map((s) => (
            <tr key={s._id}>
              <td className="px-4 py-3 font-semibold">{s.name}</td>
              <td className="px-4 py-3 text-ink-soft">{s.category}</td>
              <td className="px-4 py-3 text-xs text-ink-soft"><span className="wrap block max-w-[20rem]">{s.aliases.join(", ") || "—"}</span></td>
              <td className="px-4 py-3">{s.isActive ? <Badge tone="good">Active</Badge> : <Badge>Inactive</Badge>}</td>
              <td className="px-4 py-3"><div className="flex justify-end gap-2">
                <button className="btn-ghost" onClick={() => setEditing(s)}>Edit</button>
                <button className="btn-ghost" onClick={() => toggle(s)}>{s.isActive ? "Deactivate" : "Activate"}</button>
                <button className="btn-ghost text-red-700" onClick={() => setToDelete(s)}>Delete</button>
              </div></td>
            </tr>
          ))}
        </DataTable>
      </ListShell>
      <SkillDialog skill={editing} onClose={() => setEditing(null)} onSaved={list.reload} />
      <ConfirmDialog open={Boolean(toDelete)} title={`Delete ${toDelete?.name ?? "this skill"}?`} message="It is removed from the catalogue only. Jobs and resumes that mention it are not changed." confirmLabel="Delete" busy={busy} onConfirm={remove} onCancel={() => setToDelete(null)} />
    </AdminPageFrame>
  );
}

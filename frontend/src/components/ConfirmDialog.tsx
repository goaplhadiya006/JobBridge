import { useEffect, useRef } from "react";

interface Props { open: boolean; title: string; message: string; confirmLabel?: string; busy?: boolean; onConfirm: () => void; onCancel: () => void }

export default function ConfirmDialog({ open, title, message, confirmLabel = "Confirm", busy, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onCancel} aria-labelledby="cd-title" className="w-full max-w-sm rounded-xl border border-line dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-ink dark:text-slate-100 shadow-2xl backdrop:bg-black/60">
      <h2 id="cd-title" className="text-lg font-bold text-ink dark:text-slate-100">{title}</h2>
      <p className="mt-2 text-sm text-ink-soft dark:text-slate-400">{message}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
        <button className="btn bg-red-700 text-white hover:bg-red-800" onClick={onConfirm} disabled={busy}>{busy ? "Working…" : confirmLabel}</button>
      </div>
    </dialog>
  );
}

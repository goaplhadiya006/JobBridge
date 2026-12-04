import { cloneElement, isValidElement, ReactNode } from "react";

interface Props { label: string; htmlFor: string; error?: string; hint?: string; children: ReactNode }

export default function Field({ label, htmlFor, error, hint, children }: Props) {
  const control = isValidElement<{ "aria-invalid"?: boolean; "aria-describedby"?: string }>(children)
    ? cloneElement(children, { "aria-invalid": Boolean(error), "aria-describedby": error ? `${htmlFor}-error` : undefined })
    : children;
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1 block text-sm font-semibold text-ink dark:text-slate-200">{label}</label>
      {control}
      {hint && !error && <p className="mt-1 text-xs text-ink-soft dark:text-slate-400">{hint}</p>}
      {error && <p id={`${htmlFor}-error`} role="alert" className="mt-1 text-xs font-medium text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}

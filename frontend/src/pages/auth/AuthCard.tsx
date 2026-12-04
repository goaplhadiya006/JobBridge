import { ReactNode } from "react";

export default function AuthCard({ title, subtitle, children, className = "" }: { title: string; subtitle?: string; children: ReactNode; className?: string }) {
  return (
    <div className={`mx-auto max-w-md px-4 py-14 ${className}`}>
      <h1 className="text-center text-2xl font-extrabold">{title}</h1>
      {subtitle && <p className="mt-1 text-center text-sm text-ink-soft">{subtitle}</p>}
      <div className="mt-6 rounded-lg border border-line bg-white/95 p-6 shadow-xl backdrop-blur-sm">{children}</div>
    </div>
  );
}

import { ReactNode } from "react";

/** Shared image-free page surface for signed-in and public client content. */
export default function ClientPageFrame({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`client-page w-full min-w-0 -my-5 min-h-full bg-bridge-tint dark:bg-slate-950 px-3 py-5 sm:-my-6 sm:px-4 sm:py-6 transition-colors duration-200 ${className}`}>
      <div className="client-page-card animate-soft-in mx-auto min-h-full max-w-6xl rounded-2xl border border-white/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-3 shadow-xl sm:p-5 lg:p-6 transition-colors duration-200">
        {children}
      </div>
    </div>
  );
}

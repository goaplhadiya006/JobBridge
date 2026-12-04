import type { ApplicationStatus } from "@/types";
import { statusInfo } from "@/utils/format";

export default function StatusBadge({ status }: { status: ApplicationStatus }) {
  const s = statusInfo(status);
  return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${s.className}`}>{s.label}</span>;
}

export const MAX_RESUME_MB = 5; // mirrors the backend default (MAX_RESUME_MB); the server is the real gatekeeper

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** Quick client-side check for a friendlier message. Returns an error string, or "" when the file looks acceptable. */
export function validateResumeFile(file: File): string {
  if (!file.name.toLowerCase().endsWith(".pdf") || (file.type && file.type !== "application/pdf")) return "Only PDF files are accepted.";
  if (file.size === 0) return "That file is empty.";
  if (file.size > MAX_RESUME_MB * 1024 * 1024) return `The file is too large. The limit is ${MAX_RESUME_MB} MB.`;
  return "";
}

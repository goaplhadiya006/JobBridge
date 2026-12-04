import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { env } from "../config/env";

// Keep relative upload paths anchored to the backend package, regardless of the process working directory.
const backendDir = path.resolve(__dirname, "../..");
const root = () => path.resolve(backendDir, env.UPLOAD_DIR);

/** Resolves a storage key to an absolute path and refuses anything that escapes the upload root. */
export function resolveKey(key: string): string {
  const full = path.resolve(root(), key);
  if (full !== root() && !full.startsWith(root() + path.sep)) throw new Error("Invalid storage key");
  return full;
}

/** Saves a resume under a server-generated name. The client's filename is never used on disk. */
export async function saveResumeFile(userId: string, data: Buffer): Promise<string> {
  const key = path.posix.join("resumes", userId, `${crypto.randomUUID()}.pdf`);
  const full = resolveKey(key);
  await fsp.mkdir(path.dirname(full), { recursive: true });
  await fsp.writeFile(full, data, { flag: "wx", mode: 0o600 });
  return key;
}

/** Stores a validated candidate profile photo under a server-generated private key. */
export async function saveProfilePhoto(userId: string, ext: "jpg" | "png" | "webp", data: Buffer): Promise<string> {
  const key = path.posix.join("profile-photos", userId, `${crypto.randomUUID()}.${ext}`);
  const full = resolveKey(key);
  await fsp.mkdir(path.dirname(full), { recursive: true });
  await fsp.writeFile(full, data, { flag: "wx", mode: 0o600 });
  return key;
}

/** Stores sensitive recruiter verification documents separately from candidate resumes. */
export async function saveCompanyVerificationFile(companyId: string, data: Buffer): Promise<string> {
  const key = path.posix.join("company-verification", companyId, `${crypto.randomUUID()}.pdf`);
  const full = resolveKey(key);
  await fsp.mkdir(path.dirname(full), { recursive: true });
  await fsp.writeFile(full, data, { flag: "wx", mode: 0o600 });
  return key;
}

/** Reads a stored file fully into memory (resumes are capped at MAX_RESUME_MB). Returns null when the file is gone. */
export async function readFileBuffer(key: string): Promise<Buffer | null> {
  try { return await fsp.readFile(resolveKey(key)); }
  catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

export const openFile = (key: string) => fs.createReadStream(resolveKey(key));

/** Deleting a file that is already gone is fine. Other failures are logged, not thrown: the DB record is the source of truth. */
export async function deleteFile(key: string): Promise<void> {
  try { await fsp.unlink(resolveKey(key)); }
  catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") console.error("Failed to delete file:", err instanceof Error ? err.message : err);
  }
}

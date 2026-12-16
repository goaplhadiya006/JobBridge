import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export interface E2EFixtureCredentials {
  candidate: { email: string; password: string };
  recruiter: { email: string; password: string };
  admin: { email: string; password: string };
}

const CREDENTIALS_FILE = "phase5-fixtures.dpapi";

function localStorePaths(): { directory: string; file: string; account: string } {
  const localAppData = process.env.LOCALAPPDATA;
  const username = process.env.USERNAME;
  if (!localAppData || !path.isAbsolute(localAppData) || !username) {
    throw new Error("A Windows user-local credential store is unavailable.");
  }
  const directory = path.join(localAppData, "JobBridge", "E2E");
  return { directory, file: path.join(directory, CREDENTIALS_FILE), account: `${process.env.USERDOMAIN ? `${process.env.USERDOMAIN}\\` : ""}${username}` };
}

function runPowerShell(script: string, input?: string): string {
  const result = spawnSync("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script], {
    input,
    encoding: "utf8",
    windowsHide: true,
    timeout: 15_000,
  });
  if (result.error || result.status !== 0) throw new Error("Windows user-bound credential protection failed.");
  return result.stdout.trim();
}

export async function storeFixtureCredentials(credentials: E2EFixtureCredentials): Promise<string> {
  if (process.platform !== "win32") throw new Error("E2E credential storage requires Windows DPAPI.");
  const { directory, file, account } = localStorePaths();
  await mkdir(directory, { recursive: true });
  const plainText = JSON.stringify(credentials);
  const encrypted = runPowerShell(
    "$plain = [Console]::In.ReadToEnd(); $secure = ConvertTo-SecureString -String $plain -AsPlainText -Force; ConvertFrom-SecureString -SecureString $secure",
    plainText,
  );
  if (!encrypted) throw new Error("Windows user-bound credential protection returned no data.");
  await writeFile(file, `${encrypted}\n`, { encoding: "utf8", flag: "wx" });

  const acl = spawnSync("icacls.exe", [file, "/inheritance:r", "/grant:r", `${account}:(R,W)`], {
    encoding: "utf8",
    windowsHide: true,
    timeout: 15_000,
  });
  if (acl.error || acl.status !== 0) throw new Error("Could not restrict access to the local E2E credential file.");
  return file;
}

/** Decrypts only into the caller's process memory; callers must never log the returned object. */
export async function loadFixtureCredentials(): Promise<E2EFixtureCredentials> {
  if (process.platform !== "win32") throw new Error("E2E credential retrieval requires Windows DPAPI.");
  const { file } = localStorePaths();
  const encrypted = await readFile(file, "utf8");
  const plainText = runPowerShell(
    "$encrypted = [Console]::In.ReadToEnd().Trim(); $secure = ConvertTo-SecureString -String $encrypted; $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure); try { [Console]::Out.Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }",
    encrypted,
  );
  return JSON.parse(plainText) as E2EFixtureCredentials;
}

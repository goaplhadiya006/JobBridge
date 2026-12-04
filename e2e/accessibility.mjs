import { launch, BASE, sleep } from "./lib.mjs";

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); console.log(condition ? "PASS" : "FAIL", "-", message); };
let browser;
try {
const launched = await launch({ width: 1280, height: 900 });
browser = launched.browser;
const { p } = launched;
async function checkFormLabels(path, name) {
  await p.goto(`${BASE}${path}`, { waitUntil: "networkidle0" });
  const actualPath = new URL(p.url()).pathname;
  check(actualPath === path, `${name} route is reachable for its signed-in role`);
  const unlabeled = await p.$$eval("input:not([type=hidden]),select,textarea", (fields) => fields.filter((field) => !field.labels?.length && !field.getAttribute("aria-label") && !field.getAttribute("aria-labelledby")).map((field) => `${field.tagName.toLowerCase()}#${field.id}`));
  check(unlabeled.length === 0, `${name} form controls have accessible labels${unlabeled.length ? `: ${unlabeled.join(", ")}` : ""}`);
}

await p.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
await p.keyboard.press("Tab");
const firstFocus = await p.evaluate(() => ({ tag: document.activeElement?.tagName, text: document.activeElement?.textContent?.trim(), outline: getComputedStyle(document.activeElement).outlineStyle }));
check(firstFocus.tag === "A" && /skip to page content/i.test(firstFocus.text ?? ""), "Keyboard first reaches the skip-to-content link");
check(firstFocus.outline !== "none", "The skip link has a visible keyboard focus indicator");

const unlabeled = await p.$$eval("input:not([type=hidden]),select,textarea", (fields) => fields.filter((field) => !field.labels?.length && !field.getAttribute("aria-label") && !field.getAttribute("aria-labelledby")).map((field) => `${field.tagName.toLowerCase()}#${field.id}`));
check(unlabeled.length === 0, `Login form controls have accessible labels${unlabeled.length ? `: ${unlabeled.join(", ")}` : ""}`);
await p.click("form button:not([type=button])");
await sleep(100);
const errors = await p.$$eval('form [role="alert"]', (nodes) => nodes.map((node) => node.textContent?.trim()).filter(Boolean));
const describedErrors = await p.$$eval('form [aria-invalid="true"]', (fields) => fields.every((field) => field.getAttribute("aria-describedby")?.split(/\s+/).some((id) => document.getElementById(id)?.getAttribute("role") === "alert")));
check(errors.length > 0, "Invalid login submission announces field errors");
check(describedErrors, "Invalid login fields reference their announced error text");

await p.goto(`${BASE}/jobs`, { waitUntil: "networkidle0" });
const searchLabels = await p.$$eval('[role="search"] input', (fields) => fields.every((field) => field.labels?.length || field.getAttribute("aria-label") || field.getAttribute("aria-labelledby")));
check(searchLabels, "Job search inputs have accessible labels");
await checkFormLabels("/register", "Registration");
await checkFormLabels("/contact", "Contact");

const h = (await import("./lib.mjs")).helpers(p);
await h.uiLogin("seeker1@jobbridge.demo");
await checkFormLabels("/dashboard/profile", "Candidate profile");
await checkFormLabels("/dashboard/settings", "Candidate settings");
await h.uiLogin("recruiter1@jobbridge.demo");
await checkFormLabels("/recruiter/jobs/create", "Recruiter job posting");
await h.uiLogin("admin@jobbridge.demo");
await checkFormLabels("/admin/skills", "Admin skills");

} catch (error) {
  console.error("Accessibility check could not complete:", error);
  failures.push("Accessibility check completed without an unexpected error");
} finally {
  await browser?.close();
}
if (failures.length) process.exitCode = 1;

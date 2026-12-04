import { expect, test } from "@playwright/test";

const publicRoutes = [
  ["home", "/"],
  ["jobs listing", "/jobs"],
  ["internships", "/internships"],
  ["companies listing", "/companies"],
  ["public portfolio", "/portfolio/e2e-missing-portfolio"],
  ["about", "/about"],
  ["contact", "/contact"],
  ["verify email", "/verify-email"],
  ["unsubscribe job alert", "/unsubscribe-job-alert/e2e-invalid-token"],
  ["login", "/login"],
  ["signup", "/register"],
  ["forgot password", "/forgot-password"],
  ["reset password", "/reset-password/e2e-invalid-token"],
];
const protectedRoutesByRole = {
  candidate: [
    "/dashboard", "/dashboard/profile", "/dashboard/resume", "/dashboard/resume-builder",
    "/dashboard/portfolio", "/dashboard/applications", "/dashboard/notifications",
    "/dashboard/saved-jobs", "/dashboard/job-alerts", "/dashboard/recommendations",
    "/dashboard/settings", "/dashboard/skill-gap", "/dashboard/career-roadmap",
    "/dashboard/mock-interview", "/notifications",
  ],
  recruiter: [
    "/recruiter", "/recruiter/dashboard", "/recruiter/profile", "/recruiter/jobs",
    "/recruiter/jobs/create", "/recruiter/applications", "/recruiter/interviews",
  ],
  admin: [
    "/admin", "/admin/dashboard", "/admin/users", "/admin/companies", "/admin/moderation",
    "/admin/jobs", "/admin/internships", "/admin/applications", "/admin/skills",
    "/admin/analytics", "/admin/activity", "/admin/messages", "/admin/settings",
  ],
};

const consoleErrors = [];
const failedRequests = [];

test.beforeEach(async ({ page }, testInfo) => {
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(`[${testInfo.title}] ${message.text()}`);
  });
  page.on("pageerror", (error) => consoleErrors.push(`[${testInfo.title}] ${error.message}`));
  page.on("requestfailed", (request) => {
    const url = request.url();
    const kind = /\/api\//.test(url) ? "API" : /\.m?js(?:\?|$)/.test(url) ? "JavaScript" : "Other";
    failedRequests.push(`[${kind}] ${request.method()} ${url} :: ${request.failure()?.errorText ?? "unknown"}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 400) {
      const url = response.url();
      const kind = /\/api\//.test(url) ? "API" : /\.m?js(?:\?|$)/.test(url) ? "JavaScript" : "Other";
      failedRequests.push(`[${kind}] HTTP ${response.status()} ${url}`);
    }
  });
});

test.afterAll(() => {
  console.log("\nBrowser console errors:");
  consoleErrors.length ? consoleErrors.forEach((entry) => console.log(entry)) : console.log("none observed");
  console.log("\nFailed requests (API and JavaScript classified separately):");
  failedRequests.length ? [...new Set(failedRequests)].forEach((entry) => console.log(entry)) : console.log("none observed");
});

for (const [label, route] of publicRoutes) {
  test(`public direct route: ${label} (${route})`, async ({ page }) => {
    const response = await page.goto(route, { waitUntil: "domcontentloaded" });
    expect(response?.status(), "Vite should serve the SPA document for direct route navigation").toBe(200);
    await expect(page.locator("#root")).not.toBeEmpty({ timeout: 15_000 });
    await expect(page.locator("#root").getByRole("heading").first()).toBeVisible({ timeout: 15_000 });
    expect(new URL(page.url()).pathname).toBe(route);
  });
}

for (const [role, routes] of Object.entries(protectedRoutesByRole)) {
  test(`unauthenticated ${role} routes redirect to login`, async ({ page }) => {
    for (const route of routes) {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/login(?:\?|$)/, { timeout: 10_000 });
      await expect(page.locator("#root").getByRole("heading").first()).toBeVisible({ timeout: 10_000 });
    }
  });
}

test("recruiter can open an existing job editor and candidate application detail", async ({ page }) => {
  await signIn(page, roleAccounts.recruiter.email, roleAccounts.recruiter.home);

  await page.goto("/recruiter/jobs", { waitUntil: "domcontentloaded" });
  const editHref = await page.locator('a[href^="/recruiter/jobs/"][href$="/edit"]').first().getAttribute("href");
  expect(editHref).toBeTruthy();
  await page.goto(editHref, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#root").getByRole("heading").first()).toBeVisible();
  await expect(page).toHaveURL(/\/recruiter\/jobs\/[^/]+\/edit$/);

  await page.goto("/recruiter/applications", { waitUntil: "domcontentloaded" });
  const reviewHref = await page.locator('a[href^="/recruiter/applications/"]').first().getAttribute("href");
  expect(reviewHref).toBeTruthy();
  await page.goto(reviewHref, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#root").getByRole("heading").first()).toBeVisible();
  await expect(page).toHaveURL(/\/recruiter\/applications\/[^/]+$/);
});

const roleAccounts = {
  candidate: { email: "seeker1@jobbridge.demo", home: "/dashboard" },
  recruiter: { email: "recruiter1@jobbridge.demo", home: "/recruiter/dashboard" },
  admin: { email: "admin@jobbridge.demo", home: "/admin/dashboard" },
};

async function signIn(page, email, home) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("Demo@123");
  await Promise.all([
    page.waitForURL(new RegExp(`${home.replaceAll("/", "\\/")}(?:$|[?#])`), { timeout: 10_000 }),
    page.getByRole("button", { name: /^Log in/i }).click(),
  ]);
  await expect(page.locator("#root").getByRole("heading").first()).toBeVisible();
}

for (const [role, routes] of Object.entries(protectedRoutesByRole)) {
  const account = roleAccounts[role];
  test(`${role} test account can open its protected routes`, async ({ page }) => {
    await signIn(page, account.email, account.home);
    for (const route of routes) {
      const expected = route === "/notifications" && role === "candidate" ? "/dashboard/notifications"
        : route === "/recruiter" ? "/recruiter/dashboard"
          : route === "/admin" ? "/admin/dashboard" : route;
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(new RegExp(`${expected.replaceAll("/", "\\/")}(?:$|[?#])`), { timeout: 10_000 });
      await expect(page.locator("#root").getByRole("heading").first()).toBeVisible({ timeout: 10_000 });
    }
    await page.goto("/login", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(new RegExp(`${account.home.replaceAll("/", "\\/")}(?:$|[?#])`), { timeout: 10_000 });
  });
}

test("candidate logout clears the test session and protects dashboard routes again", async ({ page }) => {
  await signIn(page, roleAccounts.candidate.email, roleAccounts.candidate.home);
  const logoutResponse = page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith("/api/auth/logout"));
  await page.getByRole("button", { name: /log out/i }).first().click();
  expect((await logoutResponse).status()).toBe(200);
  await expect.soft(page).toHaveURL(/\/$/);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("jobbridge_token"))).toBeNull();
  await page.goBack({ waitUntil: "domcontentloaded" });
  await expect(page).not.toHaveURL(/\/dashboard(?:\/|$)/);
  await page.goForward({ waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/dashboard/settings", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/login(?:\?|$)/, { timeout: 10_000 });
});

test("seeded public job and company links open their detail routes", async ({ page }) => {
  await page.goto("/jobs", { waitUntil: "domcontentloaded" });
  const jobLink = page.locator('a[href^="/jobs/"]').first();
  await expect(jobLink).toBeVisible({ timeout: 10_000 });
  const jobHref = await jobLink.getAttribute("href");
  await page.goto(jobHref, { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/jobs\/[^/]+$/);
  await expect(page.locator("#root").getByRole("heading").first()).toBeVisible();

  await page.goto("/companies", { waitUntil: "domcontentloaded" });
  const companyLink = page.locator('a[href^="/companies/"]').first();
  await expect(companyLink).toBeVisible({ timeout: 10_000 });
  const companyHref = await companyLink.getAttribute("href");
  await page.goto(companyHref, { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/companies\/[^/]+$/);
  await expect(page.locator("#root").getByRole("heading").first()).toBeVisible();
});

test("resume PDF dependencies load only after requesting a PDF", async ({ page }) => {
  const scriptRequests = [];
  page.on("request", (request) => {
    if (request.resourceType() === "script") scriptRequests.push(request.url());
  });
  await signIn(page, roleAccounts.candidate.email, roleAccounts.candidate.home);
  await page.goto("/dashboard/resume-builder", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: /AI resume builder/i })).toBeVisible();
  expect(scriptRequests.some((url) => /jspdf|html2canvas|resumePdf/i.test(url))).toBeFalsy();

  const createButton = page.getByRole("button", { name: /create resume/i });
  if (await createButton.isVisible().catch(() => false)) await createButton.click();
  const downloadButton = page.getByRole("button", { name: /download pdf/i });
  await expect(downloadButton).toBeEnabled({ timeout: 10_000 });
  const downloadEvent = page.waitForEvent("download");
  await downloadButton.click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
  await expect(page.getByRole("status").filter({ hasText: /PDF downloaded/i })).toBeVisible({ timeout: 15_000 });
  expect(scriptRequests.some((url) => /resumePdf|jspdf/i.test(url)), "PDF generator should load on demand after the download action").toBeTruthy();
});

test("guest authentication pages render without submitting forms", async ({ page }) => {
  for (const route of ["/login", "/register", "/forgot-password"]) {
    await page.goto(route, { waitUntil: "domcontentloaded" });
    await expect(page.locator("form").first()).toBeVisible({ timeout: 10_000 });
  }
});

test("route components load on demand and PDF libraries stay out of the initial request set", async ({ page, browser }) => {
  const scripts = [];
  const allRequests = [];
  page.on("request", (request) => {
    allRequests.push(request.url());
    if (request.resourceType() === "script" && new URL(request.url()).origin === "http://127.0.0.1:5173") scripts.push(request.url());
  });

  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator("#root").getByRole("heading").first()).toBeVisible();
  expect(scripts.some((url) => /\/pages\/Home\.tsx(?:\?|$)/.test(url)), "home module should load for / route").toBeTruthy();
  expect(scripts.some((url) => /\/pages\/auth\/Login\.tsx(?:\?|$)/.test(url)), "login module must remain unloaded on Home").toBeFalsy();
  expect(scripts.some((url) => /jspdf|html2canvas|resumePdf/i.test(url)), "PDF dependencies must remain unloaded on Home").toBeFalsy();
  const initialScriptCount = scripts.length;
  const initialRequestCount = allRequests.length;

  await page.locator('a[href="/login"]').first().click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator("form").first()).toBeVisible();
  expect(scripts.some((url) => /\/pages\/auth\/Login\.tsx(?:\?|$)/.test(url)), "login module should load when /login is visited").toBeTruthy();
  const duplicateScripts = [...new Set(scripts.filter((url, index) => scripts.indexOf(url) !== index && !url.includes("/@vite/client")))];
  console.log(`Playwright Chromium version: ${browser.version()}`);
  console.log(`Initial Home requests: ${initialRequestCount} total, ${initialScriptCount} JavaScript modules; duplicates across Home -> Login: ${duplicateScripts.length}`);
  duplicateScripts.forEach((url) => console.log(`Repeated JavaScript request: ${url}`));
  expect(duplicateScripts, "navigation should not download the same JavaScript module URL more than once").toEqual([]);
});

test("Suspense fallback appears while a route module is delayed", async ({ page }) => {
  await page.route("**/src/pages/jobs/JobList.tsx*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 900));
    await route.continue();
  });
  const navigation = page.goto("/jobs", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("status").filter({ hasText: /loading page/i })).toBeVisible({ timeout: 5_000 });
  await navigation;
  await expect(page.locator("#root").getByRole("heading").first()).toBeVisible({ timeout: 15_000 });
});

test("nested direct URL refresh works and public history back/forward works", async ({ page }) => {
  const response = await page.goto("/jobs", { waitUntil: "domcontentloaded" });
  expect(response?.status()).toBe(200);
  await expect(page.locator("#root").getByRole("heading").first()).toBeVisible();
  const refreshed = await page.reload({ waitUntil: "domcontentloaded" });
  expect(refreshed?.status()).toBe(200);
  await expect(page.locator("#root").getByRole("heading").first()).toBeVisible();

  await page.goto("/about", { waitUntil: "domcontentloaded" });
  await page.locator('a[href="/contact"]').first().click();
  await expect(page).toHaveURL(/\/contact$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/about$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/contact$/);
});

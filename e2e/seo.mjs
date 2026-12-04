import { launch, helpers, BASE, sleep } from "./lib.mjs";

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); console.log(condition ? "PASS" : "FAIL", "-", message); };
let browser;
try {
const launched = await launch({ width: 1280, height: 900 });
browser = launched.browser;
const { p } = launched;
const h = helpers(p);

async function inspect(path) {
  await p.goto(`${BASE}${path}`, { waitUntil: "networkidle0" });
  await sleep(200);
  return p.evaluate(() => {
    const description = document.querySelector('meta[name="description"]')?.getAttribute("content") ?? "";
    const robots = document.querySelector('meta[name="robots"]')?.getAttribute("content") ?? "";
    const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? "";
    return {
      title: document.title,
      description,
      robots,
      canonical,
      path: window.location.pathname,
      hasRoot: Boolean(document.querySelector("#root")),
    };
  });
}

for (const path of ["/", "/jobs", "/internships", "/companies", "/about", "/contact"]) {
  const meta = await inspect(path);
  check(meta.hasRoot && meta.path === path, `Direct route loads: ${path}`);
  check(Boolean(meta.title && meta.title !== "JobBridge"), `Route-specific title exists: ${path}`);
  check(meta.description.length >= 40, `Useful description exists: ${path}`);
  check(meta.robots.startsWith("index"), `Public route is indexable: ${path}`);
  check(new URL(meta.canonical).pathname === path, `Canonical URL matches route: ${path}`);
}

await inspect("/jobs");
const jobPath = await p.$$eval('a[href^="/jobs/"]', (links) => links.map((link) => link.getAttribute("href")).find(Boolean));
if (jobPath) {
  const meta = await inspect(jobPath);
  check(meta.title.includes(" | JobBridge"), "Public job detail has a route-specific title");
  check(meta.description.length >= 40, "Public job detail has a useful description");
  check(meta.robots.startsWith("index"), "A listed public job is indexable");
  const hasUnsupportedJobPosting = await p.$eval('script[type="application/ld+json"]', (script) => script.textContent?.includes('"@type":"JobPosting"') ?? false).catch(() => false);
  check(!hasUnsupportedJobPosting, "JobPosting data is omitted unless job location eligibility can be represented accurately");
} else {
  check(false, "A public job detail link is available for SEO verification");
}

await inspect("/companies");
const companyPath = await p.$$eval('a[href^="/companies/"]', (links) => links.map((link) => link.getAttribute("href")).find(Boolean));
if (companyPath) {
  const meta = await inspect(companyPath);
  check(meta.title.includes(" | JobBridge"), "Public company detail has a route-specific title");
  check(meta.description.length >= 40, "Public company detail has a useful description");
  check(meta.robots.startsWith("index"), "A listed public company is indexable");
  check(new URL(meta.canonical).pathname === companyPath, "Company detail canonical URL matches route");
} else {
  check(false, "A public company detail link is available for SEO verification");
}

await h.uiLogin("seeker1@jobbridge.demo");
const privateMeta = await inspect("/dashboard");
check(privateMeta.robots.startsWith("noindex"), "Signed-in candidate dashboard is not indexable");
check(!privateMeta.canonical, "Private dashboard has no canonical URL");

} catch (error) {
  console.error("SEO check could not complete:", error);
  failures.push("SEO check completed without an unexpected error");
} finally {
  await browser?.close();
}
if (failures.length) process.exitCode = 1;

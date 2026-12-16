import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { launch } from "../lib.mjs";

const viewports = [
  { width: 360, height: 640 },
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
];
const routes = ["/", "/jobs", "/jobs/e2e-missing-job", "/internships", "/companies", "/about", "/contact", "/login", "/register"];
const screenshotDir = path.resolve("artifacts/phase5-browser");

test("public page layouts at the five Phase 5 viewport sizes", async ({ page }) => {
  test.setTimeout(120_000);
  await fs.mkdir(screenshotDir, { recursive: true });
  const browserConsoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const httpErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error") browserConsoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("requestfailed", (request) => failedRequests.push(`${request.method()} ${new URL(request.url()).pathname}`));
  page.on("response", (response) => {
    if (response.status() >= 400) httpErrors.push(`${response.status()} ${new URL(response.url()).pathname}`);
  });
  // The local API is intentionally not started for this layout-only pass.
  // Keep all browser requests local and let the app render its API-unavailable states.
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname)) return route.continue();
    return route.abort();
  });

  const results = [];
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    for (const route of routes) {
      const response = await page.goto(route, { waitUntil: "domcontentloaded" });
      expect(response?.status(), `SPA document for ${route} at ${viewport.width}x${viewport.height}`).toBe(200);
      await expect(page.locator("#root > *").first()).toBeVisible();
      await page.waitForTimeout(250);
      const layout = await page.evaluate(() => ({
        viewportWidth: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        bodyWidth: document.body.scrollWidth,
        header: Boolean(document.querySelector("header")),
        footer: Boolean(document.querySelector("footer")),
        visibleNavigationLinks: [...document.querySelectorAll("header a")].filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        }).length,
      }));
      expect(layout.documentWidth, `document horizontal overflow on ${route} at ${viewport.width}x${viewport.height}`)
        .toBeLessThanOrEqual(layout.viewportWidth + 1);
      expect(layout.bodyWidth, `body horizontal overflow on ${route} at ${viewport.width}x${viewport.height}`)
        .toBeLessThanOrEqual(layout.viewportWidth + 1);
      if (["/", "/login", "/register"].includes(route)) {
        await expect(page.locator("header")).toBeVisible();
        await expect(page.locator("footer")).toBeVisible();
      }
      if (["/login", "/register"].includes(route)) {
        await expect(page.locator("form").first()).toBeVisible();
        await expect(page.locator("form button").first()).toBeVisible();
      }
      if (viewport.width < 1024 && route === "/") {
        const menuToggle = page.getByRole("button", { name: "Open navigation menu" });
        await expect(menuToggle).toBeVisible();
        await menuToggle.click();
        const mobileNavigation = page.getByRole("navigation", { name: "Mobile Navigation" });
        await expect(mobileNavigation).toBeVisible();
        await expect(mobileNavigation.getByRole("link", { name: "Jobs" })).toBeVisible();
        const openMenuWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(openMenuWidth, `mobile menu overflow at ${viewport.width}x${viewport.height}`).toBeLessThanOrEqual(viewport.width + 1);
        await page.getByRole("button", { name: "Close navigation menu" }).click();
        await expect(mobileNavigation).toBeHidden();
      } else if (viewport.width >= 1024 && route === "/") {
        await expect(page.getByRole("navigation", { name: "Main Navigation" })).toBeVisible();
      }
      results.push({ viewport: `${viewport.width}x${viewport.height}`, route, ...layout });

      if (["/", "/login", "/register"].includes(route)) {
        const fileName = route === "/" ? "home" : route.slice(1);
        await page.screenshot({
          path: path.join(screenshotDir, `${fileName}-${viewport.width}x${viewport.height}.png`),
          fullPage: true,
        });
      }
    }
  }
  console.log("PHASE5_RESPONSIVE_RESULTS=" + JSON.stringify({
    pagesChecked: results.length,
    viewports: viewports.map(({ width, height }) => `${width}x${height}`),
    layouts: results,
    browserConsoleErrors: [...new Set(browserConsoleErrors)].slice(0, 20),
    pageErrors: [...new Set(pageErrors)].slice(0, 20),
    failedRequests: [...new Set(failedRequests)].slice(0, 20),
    httpErrors: [...new Set(httpErrors)].slice(0, 20),
    screenshots: screenshotDir,
  }));
});

test("shared E2E helper launches the Playwright-managed Windows browser", async () => {
  const { browser, p, issues } = await launch({ width: 375, height: 812 });
  try {
    const response = await p.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded" });
    expect(response.status()).toBe(200);
    expect(await p.$eval("#root", (root) => root.children.length > 0)).toBe(true);
    expect(issues.filter((issue) => issue.includes("pageerror"))).toEqual([]);
  } finally {
    await browser.close();
  }
});

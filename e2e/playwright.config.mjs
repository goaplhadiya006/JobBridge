import { defineConfig } from "@playwright/test";

const apiUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:5001/api";

export default defineConfig({
  testDir: "./playwright",
  testMatch: "**/*.spec.mjs",
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:5173",
    browserName: "chromium",
    headless: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node node_modules/vite/bin/vite.js --host 127.0.0.1 --mode e2e",
    cwd: "../frontend",
    url: "http://127.0.0.1:5173",
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      VITE_API_URL: apiUrl,
      VITE_SITE_URL: "http://127.0.0.1:5173",
    },
  },
});

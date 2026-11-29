import { defineConfig, devices } from "@playwright/test";
import { randomUUID } from "node:crypto";
process.env.CRM_BROWSER_RUN_ID ||= randomUUID();
export default defineConfig({
  testDir: "tests/e2e",
  globalTeardown: "./tools/browser_test_teardown.ts",
  timeout: 30000,
  fullyParallel: false,
  workers: 1,
  projects: [
    { name: "workspace", testIgnore: "**/pipeline-live.spec.ts" },
    {
      name: "live",
      testMatch: "**/pipeline-live.spec.ts",
      use: { baseURL: "http://127.0.0.1:5175" },
      timeout: 150000,
      // Shared remote PostgreSQL needs round trips beyond the local UI assertion budget.
      expect: { timeout: 15000 },
    },
  ],
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:5173",
    headless: true,
    launchOptions: {
      executablePath:
        process.env.CHROME_PATH ||
        (process.platform === "win32"
          ? "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"
          : undefined),
    },
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "npm run dev:web",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: true,
      timeout: 30000,
    },
    {
      command: "node --import tsx tools/browser_test_server.ts",
      url: "http://127.0.0.1:5175",
      reuseExistingServer: false,
      timeout: 60000,
    },
  ],
});

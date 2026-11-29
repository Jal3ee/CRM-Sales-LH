import { chromium, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
const username = process.env.QA_USERNAME,
  password = process.env.QA_PASSWORD;
if (!username || !password)
  throw new Error(
    "Provide QA_USERNAME and QA_PASSWORD through process environment.",
  );
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ||
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:5173/login");
  await page.getByLabel("Username atau email").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /Selamat datang/ }),
  ).toBeVisible();
  await expect(page.getByText("Ruang untuk peluang baru")).toBeVisible();
  const adminCheck = await page.request.get(
    "http://127.0.0.1:5173/api/v1/admin/overview",
  );
  expect(adminCheck.status()).toBe(403);
  expect((await adminCheck.json()).error.code).toBe("MFA_REQUIRED");
  await mkdir(".local", { recursive: true });
  await page.screenshot({ path: ".local/live-dashboard.png", fullPage: true });
  await page.getByRole("button", { name: "Menu profil", exact: true }).click();
  await page.getByRole("button", { name: "Keluar", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Masuk ke workspace" }),
  ).toBeVisible();
  if (errors.length)
    throw new Error(`Browser reported ${errors.length} page errors.`);
  console.log(
    JSON.stringify({
      liveDatabaseLogin: true,
      dashboard: true,
      adminMfaGate: true,
      logout: true,
      browserErrors: errors.length,
      businessDataCreated: 0,
    }),
  );
} finally {
  await browser.close();
}

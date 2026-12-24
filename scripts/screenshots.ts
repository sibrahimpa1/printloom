/**
 * Captures the README screenshots from a freshly seeded local copy (default http://localhost:3200).
 * Logs in as the demo customer from .env. Usage: npm run screenshots
 */
import "dotenv/config";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { chromePath } from "../src/lib/export/pdf";

const BASE = process.env.SCREENSHOT_URL ?? "http://localhost:3200";
const OUT = "docs/screenshots";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: chromePath(), headless: true });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 880 } })).newPage();
const shot = async (name: string, wait = 900) => {
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log(`Saved ${name}`);
};
const open = async (title: string, mode?: string) => {
  await page.goto(`${BASE}/app`);
  await page.locator("li.product").getByRole("link", { name: title }).click();
  const button = page.getByRole("navigation", { name: "Editor" }).getByRole("button", { name: mode ?? "Edit" });
  await button.click({ timeout: 30_000 });
};

await page.goto(`${BASE}/login`);
await page.fill('input[name="email"]', process.env.E2E_USER_EMAIL!);
await page.fill('input[name="password"]', process.env.E2E_USER_PASSWORD!);
await Promise.all([page.waitForURL((u) => u.pathname === "/app"), page.click("form button")]);
await page.waitForLoadState("networkidle");
await shot("products");

await open("Quiet weekend workbook", "Check");
await page.getByRole("button", { name: /Page 3 runs off/ }).click();
await shot("check", 1500);
await page.getByRole("navigation", { name: "Editor" }).getByRole("button", { name: "Versions" }).click();
await page.getByRole("button", { name: /^Sent to Ines/ }).click();
await shot("versions", 1500);

await open("Orchard supper", "Personalise");
await page.getByRole("button", { name: "Try a sample list" }).click();
await shot("personalise", 4000);

await page.getByRole("navigation", { name: "Editor" }).getByRole("button", { name: "Print" }).click();
await shot("sheets", 2000);

await open("Household budget", "Check");
await shot("formulas");

await browser.close();

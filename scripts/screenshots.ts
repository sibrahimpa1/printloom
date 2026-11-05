/**
 * Captures the README screenshots from a running instance (default http://localhost:3200)
 * with the system Chrome. Logs in with the local E2E customer and the seeded admin
 * from .env. Usage: npm run screenshots
 */
import "dotenv/config";
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "playwright-core";
import { chromePath } from "../src/lib/export/pdf";

const BASE = process.env.SCREENSHOT_URL ?? "http://localhost:3200";
const OUT = "docs/screenshots";
mkdirSync(OUT, { recursive: true });

async function login(page: Page, email: string, password: string) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click('button:has-text("Log in")')]);
}

async function shot(page: Page, path: string, name: string, wait = 1200) {
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log(`✓ ${name}`);
}

const browser = await chromium.launch({ executablePath: chromePath(), headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();

await shot(page, "/", "landing");
await shot(page, "/pricing", "pricing");
await shot(page, "/templates", "templates");

await login(page, process.env.E2E_USER_EMAIL!, process.env.E2E_USER_PASSWORD!);
await shot(page, "/app", "dashboard");
await shot(page, "/app/new", "generator");
const projects = await page.$$eval('a[href^="/app/projects/"]', (as) => as.map((a) => (a as HTMLAnchorElement).getAttribute("href")!));
const docHref = process.env.SCREENSHOT_DOC ? `/app/projects/${process.env.SCREENSHOT_DOC}` : undefined;
const sheetHref = process.env.SCREENSHOT_SHEET ? `/app/projects/${process.env.SCREENSHOT_SHEET}` : undefined;
if (docHref ?? projects[1]) await shot(page, (docHref ?? projects[1])!, "editor-document", 2500);
if (sheetHref ?? projects[0]) await shot(page, (sheetHref ?? projects[0])!, "editor-spreadsheet", 2500);
await shot(page, "/app/billing", "billing");

await ctx.clearCookies();
await login(page, process.env.SEED_ADMIN_EMAIL!, process.env.SEED_ADMIN_PASSWORD!);
await shot(page, "/admin", "admin-overview");
await shot(page, "/admin/usage", "admin-usage");
await shot(page, "/admin/customers", "admin-customers");

await browser.close();

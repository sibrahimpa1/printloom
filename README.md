<p align="center">
  <img src="src/app/icon.svg" width="64" alt="Printloom logo" />
</p>

<h1 align="center">Printloom</h1>

<p align="center"><b>The AI studio for digital products.</b><br/>
Generate planners, e-books, workbooks, calendars, invitations and <i>working</i> spreadsheets with Claude —
edit them in a beginner-friendly editor, then export to PDF, Word, Excel or Google Sheets and sell.</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-5b4bdb"></a>
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-17172b">
  <img alt="Claude" src="https://img.shields.io/badge/AI-Claude%20Opus%205.5-ff7a59">
  <img alt="Stripe" src="https://img.shields.io/badge/billing-Stripe-635bff">
</p>

![Landing page](docs/screenshots/landing.png)

## What it does

| | |
|---|---|
| **AI product generator** | 22 document categories (e-book, planner, workbook, worksheet, guide, calendar, invitation, journal, habit tracker, checklist, recipe book, meal/wedding/travel/content planners, business plan, lesson plan, kids pack, quote prints, budget binder, course companion…) plus 6 spreadsheet types, with niche, audience, tone, page count, paper size and 10 design styles. Claude returns **structured JSON** (tables, trackers, prompts with answer lines, checklists, calendars, callouts) that drives a real print layout. |
| **Spreadsheet generator** | Native `.xlsx` with **live formulas**, several linked sheets, drop-down **data validation**, **conditional formatting**, frozen panes and **native Excel charts** — budget planner, debt payoff, savings goals, business dashboard, habit tracker, invoice & payment log. **Open in Google Sheets** uploads it to the user's own Drive (OAuth, `drive.file` scope) as a native Google Sheet. |
| **Editor** | Live preview, click-to-edit any block, pages & blocks panel, text/colours/fonts/layout/margins/decorations, image upload, tables and trackers; a grid editor for spreadsheets with a formula bar, instant recalculation, drop-downs and chart previews. Undo/redo, **autosave** with conflict detection, and **continue where you left off**. |
| **Export & templates** | Print-ready **PDF** (headless Chrome renders the same HTML as the editor), editable **DOCX**, **XLSX**. A seeded **template library** of 18 designs (free + premium). |
| **Accounts & billing** | Email/password auth (Argon2id, hashed DB sessions, login throttling). **Stripe Checkout + Customer Portal**, monthly and annual plans, signature-verified idempotent **webhooks** that set entitlements, **server-side paywall** for downloads/Google Sheets/premium templates, **per-plan monthly AI credits** with atomic reservation and refunds on failure. |
| **Admin dashboard** | MRR, customers (search, detail, bonus credits, roles, disable), subscriptions, templates (publish/premium/featured, create from a project), categories (rename, reorder, enable), AI usage & costs (tokens, $ by day/model/category/customer), full activity log. |

<table>
<tr><td><img src="docs/screenshots/editor-document.png" alt="Document editor"/></td><td><img src="docs/screenshots/editor-spreadsheet.png" alt="Spreadsheet editor"/></td></tr>
<tr><td align="center">Document editor with live preview</td><td align="center">Spreadsheet editor with live formulas</td></tr>
<tr><td><img src="docs/screenshots/generator.png" alt="Generator"/></td><td><img src="docs/screenshots/templates.png" alt="Template library"/></td></tr>
<tr><td align="center">AI generator</td><td align="center">Template library</td></tr>
<tr><td><img src="docs/screenshots/pricing.png" alt="Pricing"/></td><td><img src="docs/screenshots/admin-overview.png" alt="Admin"/></td></tr>
<tr><td align="center">Plans (Stripe Checkout)</td><td align="center">Admin dashboard</td></tr>
</table>

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js app<br/>generator · editor · billing]
    PV[Preview iframe<br/>same HTML as PDF]
  end
  subgraph Web["Next.js 16 (App Router)"]
    SA[Server actions & route handlers]
    PW[Paywall + credits<br/>entitlements]
    EX[Exporters<br/>PDF · DOCX · XLSX]
    WH[/Stripe webhook/]
  end
  subgraph Worker["Worker (pg-boss)"]
    GEN[Generation jobs]
  end
  PG[(Postgres<br/>Drizzle ORM)]
  CL[Claude API<br/>structured outputs]
  ST[Stripe]
  GD[Google Drive API]
  UI --> SA --> PG
  SA -- enqueue --> PG
  PG -- job --> GEN --> CL
  GEN --> PG
  SA --> EX
  EX -- headless Chrome --> PV
  SA -- Checkout / Portal --> ST -- events --> WH --> PG
  SA -- .xlsx upload + convert --> GD
```

**Key design decisions**

- **One spec, many renderers.** A product is a JSON spec in Postgres (`DocSpec` or `SheetSpec`, validated with Zod). The editor mutates the spec; the HTML renderer powers both the live preview and the PDF (Chrome prints the same markup), so what you see is what you download. DOCX and XLSX exporters read the same spec.
- **Claude writes content, code writes structure.** Documents: Claude fills a strict JSON schema of printable blocks; Printloom adds ids, theme and layout, so output can't break the design. Spreadsheets: Claude writes realistic inputs and labels for a *blueprint*; formulas, validation and charts are generated by code, so every workbook calculates correctly. Refusals fall back server-side (`fallbacks: "default"`).
- **Charts ExcelJS can't make.** ExcelJS writes formulas/styles/validation but no charts, so `src/lib/sheet/charts.ts` injects DrawingML chart parts into the `.xlsx` package (chart XML, drawings, relationships, content types) with cached values.
- **A formula engine of our own (MIT).** `fast-formula-parser` + `formula.js` evaluate every workbook for live recalculation in the browser and for cached results in the file. `npm run verify:xlsx` has LibreOffice recalculate every generated workbook independently and compares **all formula cells** (781 of them, 0 mismatches) — this runs in CI.
- **Background jobs without extra infrastructure.** Generation runs on `pg-boss`, a durable queue stored in Postgres. Pro customers get queue priority. Scale by adding worker containers.
- **Billing you can trust.** Webhooks are signature-verified, idempotent (event ids stored once) and order-independent (subscriptions are re-fetched from Stripe rather than trusting payload order). The checkout return page also syncs directly, so access is granted even if a webhook is delayed. Credits are reserved inside a transaction with a per-user advisory lock — concurrent requests can't overspend (covered by a DB integration test).

## Quick start

**Requirements:** Node 22+, Docker (for Postgres), Chrome/Chromium (PDF export).

```bash
git clone https://github.com/sibrahimpa1/printloom.git && cd printloom
cp .env.example .env
docker compose up -d db
npm install
npm run db:migrate && npm run db:seed
npm run dev        # web on http://localhost:3200 + background worker
```

Log in as the seeded admin (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env`) or sign up as a customer.

**Everything works without keys**: AI runs in *demo mode* (deterministic built-in content), billing is *simulated* (the Subscribe button activates a local plan, with cancel/expire controls), and Google Sheets shows how to configure it. Add the keys below to switch each integration to live.

**Run the whole product in Docker:**

```bash
docker compose up --build    # db + web (migrates & seeds on start) + worker
```

## Connecting the real services

| Variable | Where to get it |
|---|---|
| `ANTHROPIC_API_KEY` | [console.anthropic.com](https://console.anthropic.com) → API Keys. Model defaults to `claude-opus-5-5` (`ANTHROPIC_MODEL`). |
| `STRIPE_SECRET_KEY` | Stripe Dashboard in **Test mode** → Developers → API keys → Secret key (`sk_test_…`). Then run `npm run stripe:setup` to create the Creator/Pro products, monthly/annual prices (by lookup key) and a Customer Portal configuration. |
| `STRIPE_WEBHOOK_SECRET` | Local: `stripe listen --api-key $STRIPE_SECRET_KEY --forward-to localhost:3200/api/stripe/webhook` prints `whsec_…`. Production: add an endpoint for `/api/stripe/webhook` with events `checkout.session.completed`, `customer.subscription.*`, `invoice.paid`, `invoice.payment_failed`. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google Cloud Console → enable **Google Drive API** → OAuth consent screen → Credentials → OAuth client (Web application) with redirect URI `{APP_URL}/api/google/callback`. |
| `APP_SECRET` | `openssl rand -base64 32` — encrypts stored Google refresh tokens (AES-256-GCM). |

Test card for Stripe test mode: `4242 4242 4242 4242`, any future date, any CVC.

## Plans

| | Free | Creator | Pro |
|---|---|---|---|
| Price | $0 | $19/mo · $190/yr | $39/mo · $390/yr |
| AI credits / month | 3 | 60 | 250 |
| Pages per product | 6 | 20 | 40 |
| PDF / Word / Excel downloads | — | ✓ | ✓ |
| Open in Google Sheets | — | ✓ | ✓ |
| Premium templates, commercial license | — | ✓ | ✓ |
| Priority generation queue | — | — | ✓ |

A credit = one spreadsheet or a document of up to 6 pages (7–15 pages: 2, 16+: 3). Failed generations are refunded automatically. Plans live in `src/lib/billing/plans.ts`.

## Testing

```bash
npm test             # 79 tests: generators, formula engine, xlsx structure, entitlements, webhooks, credits (DB)
npm run verify:xlsx  # LibreOffice recalculates every workbook and must match cell by cell
npm run typecheck && npm run lint
npm run screenshots  # regenerate docs/screenshots from a running instance
```

CI (`.github/workflows/ci.yml`) runs typecheck, lint, migrations, the full test suite against Postgres, a production build, the LibreOffice verification and a Docker build.

## Project structure

```
src/
  app/
    (marketing)/        landing, pricing, public templates
    (auth)/             login, signup, server actions
    app/                studio: dashboard, generator, editor, templates, billing, account
    admin/              admin dashboard (role-gated)
    api/                autosave, exports, assets, Google OAuth, Stripe webhook, health
  lib/
    ai/                 Claude client, schemas, prompts, demo generator, pricing
    doc/                DocSpec types, themes, HTML renderer (preview + PDF)
    sheet/              SheetSpec, blueprints, formula engine, xlsx + chart injection
    export/             PDF (headless Chrome) and DOCX exporters
    billing/            plans & entitlements, credits, Stripe, webhook logic, demo billing
    jobs/               pg-boss queue and generation handler
    google/             Drive upload with conversion
    db/                 Drizzle schema & client
  worker.ts             background worker entrypoint
scripts/                migrate, seed, stripe:setup, verify:xlsx, screenshots
tests/                  vitest suites
```

## Scaling notes

- Web and worker are stateless; run several of each behind a load balancer. Generation throughput scales with worker replicas (`WORKER_CONCURRENCY` per worker).
- Uploaded images go through a tiny storage module (`src/lib/storage.ts`) on a volume; swap it for S3/R2 for multi-host deployments.
- PDF rendering reuses one headless browser per process; move exports to the queue if they become a bottleneck.
- Hot paths are indexed (`projects(user_id, updated_at)`, `ai_usage(user_id, created_at)`, `activity(created_at)`), and credit checks are a single indexed aggregate.

## Security

Argon2id password hashes · session tokens stored as SHA-256 · `httpOnly`/`SameSite=Lax` cookies · login throttling · server-side role and entitlement checks on every route · Zod validation of every saved spec · optimistic concurrency on autosave · uploaded images type/size-checked and served with a sandboxing CSP · OAuth `state` checks · Stripe signature verification · Google tokens encrypted at rest.

## Author

**Senka Ibrahimpašić** — full-stack developer building AI products.
GitHub [@sibrahimpa1](https://github.com/sibrahimpa1)

## License

[MIT](LICENSE)

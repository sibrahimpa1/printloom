# Printloom

A studio for printables and spreadsheets: write a brief, get a planner, workbook, invitation or working budget sheet, edit it on the page, check it for print and download it. One design can be printed for a whole customer list.

**[Live demo](https://sibrahimpa1.github.io/printloom/)**

![The print check, showing a page that runs off the paper](docs/screenshots/check.png)

## What it does

- **Make.** A brief becomes a finished product: planners, e-books, workbooks, calendars, invitations, or an Excel workbook with live formulas, drop-downs and charts. A template library does the same without a brief.
- **Edit on the page.** Double-click a heading and type. Pages, blocks, colours, fonts, paper size and images sit in the panel beside it. Everything autosaves, with undo.
- **Check for print.** Finds content that runs off the paper, images too small for their printed size, faint colours, missing bleed, leftover placeholders and calendars that are over. Most findings come with a fix, and Fix all is one undo step.
- **Personalise.** Put `{{guest_name}}` in a design, add a CSV and see every copy before printing. Long names are shrunk to fit; missing values are flagged. Download one PDF each or one for the lot, with bleed and crop marks if the design has them.
- **Print on real paper.** Fold a workbook into a booklet, or put two or four pages on a sheet with cut marks. See both sides of every sheet and how much paper it takes. A customer list is laid out so that one cut through the pile leaves the copies in list order.
- **Versions.** Compare any earlier version page by page and word by word, bring back a single block, a page or everything, or open the old version as a copy.
- **Check formulas.** Finds references that point nowhere, loops, totals that miss a row, numbers stored as text and figures typed over a formula.
- **Run it.** Plans, monthly credits, Stripe billing, Google Sheets export and an admin area.

| | |
|---|---|
| ![Personalised copies](docs/screenshots/personalise.png) | ![Comparing versions](docs/screenshots/versions.png) |
| ![A guest list on shared sheets](docs/screenshots/sheets.png) | ![Formula check](docs/screenshots/formulas.png) |
| ![Products](docs/screenshots/products.png) | |

## Run it

Needs Node 22, Docker for Postgres, and Chrome or Chromium for PDFs.

```bash
cp .env.example .env
docker compose up -d db
npm install
npm run db:migrate && npm run db:seed
npm run dev
```

Open http://localhost:3200 and log in with the demo customer or the admin from `.env`. `docker compose up --build` runs the web app, the worker and the database together.

No keys are needed. Without them, products are made from built-in sample content, billing is simulated and Google Sheets is off. The app shows a "Demo data" tag while that is so.

| Variable | Turns on |
|---|---|
| `ANTHROPIC_API_KEY` | Writing by Claude |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Real billing. `npm run stripe:setup` creates the products and prices |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Open in Google Sheets. Redirect to `{APP_URL}/api/google/callback` |
| `APP_SECRET` | Encryption of stored Google tokens. Required for Google outside localhost |

`.env.example` describes the rest.

### The demo

The live demo is the same app without its server. The editors, checks, fixes, versions and Word and Excel files run in the browser and changes stay there. PDFs go through the browser's print dialog. Briefs become built-in sample text; billing, sign-up, Google Sheets and admin are left out.

```bash
npm run demo:build   # static files in out/
npm run demo:check   # uses them in headless Chrome at three widths
```

`demo/api.ts` answers the editor's API calls. A contract test sends the same requests to it and to the real routes and compares the answers.

## How it is built

```mermaid
flowchart LR
  B[Browser: editor and checks] --> W[Next.js: pages, API, paywall]
  W --> P[(Postgres: products, versions, queue)]
  P --> K[Worker: generation, print runs]
  K --> C[Claude API]
  K --> H[Headless Chrome]
  W --> H
  S[Stripe] --> W
  W --> G[Google Drive]
```

- **One document, one renderer.** A product is a validated JSON document. The same HTML draws the editor and the PDF, so the check measures the layout that will be printed.
- **The model writes words, code does the rest.** Claude fills a schema of blocks, or the inputs of a spreadsheet blueprint. Layout, formulas, charts and every check are ordinary code.
- **Fixes are pure functions.** Each one takes a document and returns a new one, so it can be tested without a browser and undone in one step. Fixing an overlong page moves blocks, splits tables between rows, or scales the page a little; it never drops text.
- **Two tabs, one product.** A save based on an old version is merged block by block, and undo takes back only what was done in this tab. Only when both tabs changed the same thing does the app ask which to keep.
- **Print runs survive restarts.** Each copy is recorded as it is finished. A worker that dies loses its lease and the next one carries on from there.
- **Credits can't be overspent.** They are reserved in a transaction before work starts and returned if it fails.
- **Charts and formulas in real Excel files.** ExcelJS can't write charts, so they are added to the file package directly. In CI, LibreOffice recalculates every generated workbook and must agree with the built-in engine.

`src/lib/doc` and `src/lib/sheet` hold the document and spreadsheet logic, `src/lib/jobs` the worker, `src/app` the pages and API.

## Safety

Each of these has a test:

- Customers can only open their own products, versions, runs and images.
- Requests that change something must come from the app's own origin.
- The browser that makes PDFs runs no scripts and makes no network requests, whatever a document contains.
- Uploaded files are checked by content, and size limits hold while the body is still arriving.
- Stripe events are verified and processed once, and an event that fails halfway is retried.
- Login attempts are limited, and changing a password signs out other devices.
- Simulated billing is off on a deployed app unless it is switched on by name.

## Tests

```bash
npm test
npm run typecheck && npm run lint
npm run verify:xlsx   # needs LibreOffice
npm run screenshots   # from a freshly seeded local copy
```

Database tests need Postgres, and layout tests need Chrome. They are skipped when those are missing, except in CI, where they must run.

## Limits

- The check covers what can be read from the document and its layout. It does not convert to CMYK or embed a print profile.
- Shared sheets print pages edge to edge without bleed, so an office printer leaves its usual white margin. Thick booklets are not adjusted for the way inner sheets creep outwards.
- Personalised runs are for documents, not spreadsheets.
- Word files hold PNG, JPG and GIF images. WEBP and SVG leave a marked line where the picture goes; the PDF has them.
- Uploaded images live on a disk volume, so several web servers need shared storage.
- There is no email: password reset and address confirmation are not built.

## License

[MIT](LICENSE)

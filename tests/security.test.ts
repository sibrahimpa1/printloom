import nextConfig from "../next.config";
/** Each test here pins a hole that was open before. */
import { createServer } from "node:http";
import { NextRequest } from "next/server";
import { afterAll, describe, expect, it } from "vitest";
import { docSpecSchema } from "@/lib/doc/types";
import { docCss, renderDocHtml } from "@/lib/doc/render-html";
import { sheetSpecSchema } from "@/lib/sheet/types";
import { evaluateSpec } from "@/lib/sheet/evaluate";
import { countable } from "@/lib/billing/entitlements";
import { closeBrowser, renderPdf, withDocPage } from "@/lib/export/pdf";
import { BusyError, Gate } from "@/lib/export/gate";
import { BodyTooLargeError, contains, readBody, safePath } from "@/lib/http";
import { sniffImage } from "@/lib/image";
import { features, env } from "@/lib/env";
import { proxy } from "@/proxy";
import { chromeUp, doc, themeOf } from "./helpers";

afterAll(closeBrowser);
const BREAKOUT = "</style><script>alert(1)</script>";

describe("document input", () => {
  it("refuses colours, fonts and style ids that could break out of the stylesheet", () => {
    const theme = themeOf("minimal");
    expect(docSpecSchema.safeParse(doc([], { theme })).success).toBe(true);
    for (const bad of [
      { ...theme, palette: { ...theme.palette, primary: BREAKOUT } },
      { ...theme, palette: { ...theme.palette, primary: "url(http://x/)" } },
      { ...theme, headingFont: `x';} ${BREAKOUT}` },
      { ...theme, styleId: BREAKOUT },
    ]) expect(docSpecSchema.safeParse(doc([], { theme: bad })).success).toBe(false);
  });

  it("keeps a bad stored theme out of the stylesheet even if it skipped validation", () => {
    const theme = themeOf("minimal");
    const css = docCss({ ...theme, headingFont: BREAKOUT, palette: { ...theme.palette, primary: BREAKOUT } }, "print");
    expect(css).not.toContain("<");
  });

  it("renders no script and escapes text in every mode", () => {
    for (const mode of ["preview", "print"] as const) {
      const html = renderDocHtml(doc([{ id: "a", type: "heading", level: 1, text: "<img src=x onerror=alert(1)>" }]), { mode });
      expect(html).not.toMatch(/<script|<img src=x/);
    }
  });

  it("drops image addresses: only uploaded assets can be placed", () => {
    const parsed = docSpecSchema.parse(doc([{ id: "a", type: "image", height: 100, url: "http://169.254.169.254/" } as never]));
    expect(JSON.stringify(parsed)).not.toContain("169.254");
  });

  it("bounds sizes that would exhaust memory", () => {
    expect(docSpecSchema.safeParse(doc([{ id: "a", type: "lines", count: 1e9 }])).success).toBe(false);
  });
});

describe("spreadsheet input", () => {
  const sheet = (over: object = {}) => ({ name: "A", colWidths: [10], rows: [[{ v: 1 }]], merges: [], validations: [], conditional: [], charts: [], ...over });
  const book = (sheets: object[]) => ({ version: 1, kind: "spreadsheet", title: "T", category: "budget", blueprint: "x", currency: "USD", theme: { primary: "#112233", accent: "#112233", surface: "#ffffff", font: "Arial" }, sheets });

  it("refuses names Excel can't open, duplicates and runaway ranges", () => {
    expect(sheetSpecSchema.safeParse(book([sheet()])).success).toBe(true);
    for (const sheets of [[sheet({ name: "a/b" })], [sheet({ name: "x".repeat(32) })], [sheet(), sheet({ name: "a" })], [sheet({ merges: ["A1:A999999999"] })], [sheet({ merges: ["B2:A1"] })]]) {
      expect(sheetSpecSchema.safeParse(book(sheets)).success).toBe(false);
    }
  });

  it("stops formulas that would hold the server for minutes", () => {
    const rows = Array.from({ length: 2000 }, () => Array.from({ length: 20 }, () => ({ v: 1, f: "SUM(A1:T2000)" })));
    const spec = sheetSpecSchema.parse(book([sheet({ colWidths: Array(20).fill(10), rows: rows.map((r, i) => r.map((c, j) => (j < 10 ? { v: i } : { v: null, f: "SUM(A1:J2000)" }))) })]));
    const started = Date.now();
    evaluateSpec(spec);
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});

describe("PDF browser", () => {
  it("makes no network request, whatever the document contains", async (ctx) => {
    if (!chromeUp()) ctx.skip();
    let hits = 0;
    const server = createServer((_, res) => { hits++; res.end("secret"); });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const at = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const title = await withDocPage(`<title>t</title><img src="${at}/a"><link rel=stylesheet href="${at}/b"><iframe src="${at}/c"></iframe><iframe src="file:///etc/hosts"></iframe><script>document.title="ran"</script>`, { width: 400, height: 400 }, (p) => p.title());
      expect(title).toBe("t"); // scripts are off too
      expect(hits).toBe(0);
    } finally {
      server.close();
    }
    expect((await renderPdf(doc())).subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("queues past its limit and gives up instead of piling up", async () => {
    const gate = new Gate(1, 30);
    let release = () => {};
    const first = gate.run(() => new Promise<void>((r) => { release = r; }));
    await expect(gate.run(async () => 1)).rejects.toBeInstanceOf(BusyError);
    const third = gate.run(async () => 3);
    release();
    await first;
    expect(await third).toBe(3);
  });
});

describe("requests", () => {
  const req = (path: string, init: { method?: string; headers?: Record<string, string> } = {}) => new NextRequest(`http://localhost:3200${path}`, { ...init, headers: { host: "localhost:3200", ...init.headers } });

  it("refuses changes sent by another website, except Stripe's signed webhook", () => {
    const evil = { method: "POST", headers: { origin: "https://evil.example" } };
    expect(proxy(req("/api/projects/x", evil)).status).toBe(403);
    expect(proxy(req("/api/google/disconnect", { method: "POST", headers: { origin: "null" } })).status).toBe(403);
    expect(proxy(req("/api/projects/x", { method: "PATCH", headers: { origin: "http://localhost:3200" } })).status).toBe(200);
    expect(proxy(req("/api/stripe/webhook", evil)).status).toBe(200);
  });

  it("gives every page its own script nonce", () => {
    const a = proxy(req("/")).headers.get("content-security-policy")!, b = proxy(req("/")).headers.get("content-security-policy")!;
    expect(a).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
    expect(a).toContain("frame-ancestors 'none'");
    expect(a).not.toBe(b);
  });

  it("only sends people to paths on this site after sign-in", () => {
    for (const bad of ["//evil.example", "/\\evil.example", "/\t/evil.example", "https://evil.example", "javascript:alert(1)", null, 5]) expect(safePath(bad, "/app")).toBe("/app");
    expect(safePath("/app/new?category=ebook#x", "/app")).toBe("/app/new?category=ebook#x");
  });

  it("stops reading a body at the limit", async () => {
    const stream = new ReadableStream({ pull: (c) => c.enqueue(new Uint8Array(1024)) }); // never ends
    await expect(readBody(new Request("http://x", { method: "POST", body: stream, duplex: "half" } as RequestInit), 10_000)).rejects.toBeInstanceOf(BodyTooLargeError);
  });
});

describe("uploads", () => {
  const png = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
  png.writeUInt32BE(640, 16);
  png.writeUInt32BE(480, 20);

  it("reads the type and size from the bytes", () => {
    expect(sniffImage(png)).toEqual({ mime: "image/png", width: 640, height: 480 });
    expect(sniffImage(Buffer.from(`<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>`))?.mime).toBe("image/svg+xml");
    expect(sniffImage(Buffer.from("<html><script>alert(1)</script></html> padding padding"))).toBeNull();
  });

  it("refuses images that unpack to gigabytes", () => {
    const bomb = Buffer.from(png);
    bomb.writeUInt32BE(60_000, 16);
    bomb.writeUInt32BE(60_000, 20);
    expect(sniffImage(bomb)).toBeNull();
  });
});

describe("deployment defaults", () => {
  const withEnv = (vars: Record<string, string | undefined>, fn: () => void) => {
    const old = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
    const set = (v: Record<string, string | undefined>) => Object.entries(v).forEach(([k, x]) => (x === undefined ? delete process.env[k] : (process.env[k] = x)));
    set(vars);
    try { fn(); } finally { set(old); }
  };

  it("doesn't hand out paid plans on a public deployment that has no Stripe key", () => {
    withEnv({ APP_URL: "https://shop.example", STRIPE_SECRET_KEY: undefined, DEMO_BILLING: undefined }, () => expect(features.demoBilling).toBe(false));
    withEnv({ APP_URL: "http://localhost:3200", STRIPE_SECRET_KEY: undefined }, () => expect(features.demoBilling).toBe(true));
    withEnv({ APP_URL: "http://localhost:3200", STRIPE_SECRET_KEY: "sk_test_x" }, () => expect(features.demoBilling).toBe(false));
    expect(countable([{ demo: true }, { demo: false }], false)).toEqual([{ demo: false }]);
  });

  it("won't encrypt Google tokens with the example secret in public", () => {
    withEnv({ APP_URL: "https://shop.example", APP_SECRET: "change-me-to-a-long-random-string-0123456789", GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b" }, () => {
      expect(env.appSecret).toBeNull();
      expect(features.googleLive).toBe(false);
    });
  });
});

describe("small things that broke in a real browser", () => {
  it("lets the sandboxed preview, which has no origin, load the fonts and nothing else", async () => {
    const rules = await nextConfig.headers!();
    const open = rules.filter((r) => r.headers.some((h) => h.key === "Access-Control-Allow-Origin"));
    expect(open.map((r) => r.source)).toEqual(["/fonts/:path*"]);
  });

  it("searches for a percent sign instead of matching everything", () => {
    expect(contains("50%_a\\b")).toBe("%50\\%\\_a\\\\b%");
  });
});

import { NextResponse, type NextRequest } from "next/server";

/**
 * Runs before every page and API route:
 *  - refuses state-changing requests that another website sent;
 *  - gives each page a content security policy with a fresh nonce;
 *  - bounces visitors without a session cookie (the real check happens per request on the server).
 */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && !isSameSite(req) && pathname !== "/api/stripe/webhook") {
    return NextResponse.json({ error: "Cross-site request refused" }, { status: 403 });
  }
  if (pathname.startsWith("/api/")) return NextResponse.next();

  if (/^\/(app|admin)(\/|$)/.test(pathname) && !req.cookies.get("pl_session")) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development");
  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("content-security-policy", csp);
  if (process.env.APP_URL?.startsWith("https://")) res.headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  return res;
}

/** Browsers send Origin with every cross-site POST. No Origin means it isn't a browser form, so there are no cookies to abuse. */
export function isSameSite(req: { headers: Headers }): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  const hosts = [req.headers.get("host")];
  try {
    if (process.env.APP_URL) hosts.push(new URL(process.env.APP_URL).host);
    return hosts.includes(new URL(origin).host);
  } catch {
    return false;
  }
}

export function contentSecurityPolicy(nonce: string, dev: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self' https://checkout.stripe.com https://billing.stripe.com",
    "frame-ancestors 'none'",
  ].join("; ");
}

export const config = { matcher: ["/((?!_next/static|_next/image|fonts/|icon.svg|favicon.ico).*)"] };

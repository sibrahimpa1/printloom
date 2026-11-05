import { NextResponse, type NextRequest } from "next/server";

/** Cheap gate: bounce visitors without a session cookie. Real checks happen server-side per request. */
export function proxy(req: NextRequest) {
  if (!req.cookies.get("pl_session")) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", req.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/app/:path*", "/admin/:path*"] };

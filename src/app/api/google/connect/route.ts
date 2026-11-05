import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { getUser } from "@/lib/auth/session";
import { authUrl } from "@/lib/google/drive";
import { env, features } from "@/lib/env";

export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.redirect(`${env.appUrl}/login`);
  if (!features.googleLive) return NextResponse.redirect(`${env.appUrl}/app/account?google=not-configured`);
  const ret = new URL(req.url).searchParams.get("return") ?? "/app/account";
  const state = randomBytes(24).toString("base64url");
  // CSRF protection for the OAuth round trip: state must come back identical.
  (await cookies()).set("pl_google_state", JSON.stringify({ state, ret: ret.startsWith("/") && !ret.startsWith("//") ? ret : "/app/account" }), { httpOnly: true, sameSite: "lax", secure: env.appUrl.startsWith("https://"), maxAge: 600, path: "/" });
  return NextResponse.redirect(authUrl(state));
}

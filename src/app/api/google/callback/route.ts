import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getUser } from "@/lib/auth/session";
import { connectGoogle } from "@/lib/google/drive";
import { env } from "@/lib/env";
import { logActivity } from "@/lib/activity";

export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.redirect(`${env.appUrl}/login`);
  const url = new URL(req.url);
  const jar = await cookies();
  const saved = jar.get("pl_google_state")?.value;
  jar.delete("pl_google_state");
  const { state, ret } = saved ? (JSON.parse(saved) as { state: string; ret: string }) : { state: null, ret: "/app/account" };
  if (!state || url.searchParams.get("state") !== state) return NextResponse.redirect(`${env.appUrl}/app/account?google=state-mismatch`);
  const code = url.searchParams.get("code");
  if (!code) return NextResponse.redirect(`${env.appUrl}${ret}${ret.includes("?") ? "&" : "?"}google=denied`);
  try {
    const email = await connectGoogle(user.id, code);
    await logActivity(user.id, "google.connected", { email });
    return NextResponse.redirect(`${env.appUrl}${ret}${ret.includes("?") ? "&" : "?"}google=connected`);
  } catch (e) {
    console.error(e);
    return NextResponse.redirect(`${env.appUrl}/app/account?google=error`);
  }
}

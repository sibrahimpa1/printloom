import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth/session";
import { disconnectGoogle } from "@/lib/google/drive";
import { env } from "@/lib/env";

export async function POST() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await disconnectGoogle(user.id);
  return NextResponse.redirect(`${env.appUrl}/app/account?google=disconnected`, 303);
}

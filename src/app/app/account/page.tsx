import { requireUser } from "@/lib/auth/session";
import { googleAccount } from "@/lib/google/drive";
import { features } from "@/lib/env";
import { logoutAction } from "@/app/(auth)/actions";
import { PasswordForm } from "./password-form";

export const metadata = { title: "Account" };

const GOOGLE: Record<string, string> = { connected: "Google Drive is connected.", disconnected: "Google Drive was disconnected." };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const user = await requireUser();
  const [g, { google }] = [await googleAccount(user.id), await searchParams];
  return (
    <div className="max-w-2xl divide-y divide-line">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-8">
        <div><h1 className="title">{user.name || "Account"}</h1><p className="mt-1">{user.email}</p></div>
        <form action={logoutAction}><button className="btn btn-outline">Log out</button></form>
      </div>
      <section className="space-y-3 py-8"><h2 className="subtitle">Password</h2><PasswordForm /></section>
      <section className="space-y-3 py-8">
        <h2 className="subtitle">Google Drive</h2>
        {google && <p className="note" role="status">{GOOGLE[google] ?? "Google Drive wasn't connected. Try again."}</p>}
        {!features.googleLive ? <p className="text-muted">Not available on this server.</p> : g ? (
          <form action="/api/google/disconnect" method="post" className="flex flex-wrap items-center gap-3"><span>Connected{g.email ? ` as ${g.email}` : ""}</span><button className="btn btn-outline btn-sm">Disconnect</button></form>
        ) : (<>
          <p>Printloom only sees the files it creates.</p>
          <a href="/api/google/connect" className="btn btn-outline">Connect</a>
        </>)}
      </section>
    </div>
  );
}

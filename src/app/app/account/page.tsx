import { requireUser } from "@/lib/auth/session";
import { googleAccount } from "@/lib/google/drive";
import { features } from "@/lib/env";

export const metadata = { title: "Account" };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const user = await requireUser();
  const g = await googleAccount(user.id);
  const { google } = await searchParams;
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-5 py-8 md:px-8">
      <h1 className="display text-3xl font-semibold">Account</h1>
      <div className="card p-6">
        <p className="text-sm text-muted">Signed in as</p>
        <p className="font-semibold">{user.name || user.email}</p>
        <p className="text-sm text-ink-2">{user.email} · member since {user.createdAt.toLocaleDateString("en-US", { dateStyle: "medium" })}</p>
      </div>
      <div className="card p-6">
        <p className="font-semibold">Google Drive</p>
        <p className="mt-1 text-sm text-muted">Connect once to open spreadsheets directly in Google Sheets. Printloom only gets access to files it creates (drive.file scope).</p>
        {google && <p className="mt-3 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand">Google: {google.replace("-", " ")}</p>}
        <div className="mt-4">
          {!features.googleLive ? (
            <p className="text-sm text-[#9a3b22]">Not configured on this server yet — add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env.</p>
          ) : g ? (
            <form action="/api/google/disconnect" method="post" className="flex items-center gap-3">
              <span className="text-sm">Connected{g.email ? ` as ${g.email}` : ""}</span>
              <button className="btn btn-outline btn-sm">Disconnect</button>
            </form>
          ) : (
            <a href="/api/google/connect" className="btn btn-dark">Connect Google Drive</a>
          )}
        </div>
      </div>
    </div>
  );
}

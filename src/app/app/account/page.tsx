import { requireUser } from "@/lib/auth/session";
import { googleAccount } from "@/lib/google/drive";
import { features } from "@/lib/env";
import { logoutAction } from "@/app/(auth)/actions";
import { HardDrive, KeyRound, LogOut } from "lucide-react";
import { Panel } from "@/components/card";
import { PasswordForm } from "./password-form";

export const metadata = { title: "Account" };

const GOOGLE: Record<string, string> = { connected: "Google Drive is connected.", disconnected: "Google Drive was disconnected." };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const user = await requireUser();
  const [g, { google }] = [await googleAccount(user.id), await searchParams];
  const name = user.name || "Account";
  return (
    <div className="mx-auto max-w-4xl">
      <section className="card mb-5 flex flex-wrap items-center gap-4">
        <span aria-hidden className="grid size-14 place-items-center rounded-2xl bg-(image:--accent) text-[19px] font-semibold text-white">{name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span>
        <div className="mr-auto min-w-0"><h1 className="title break-words">{name}</h1><p className="break-all text-muted">{user.email}</p></div>
        <form action={logoutAction}><button className="btn btn-outline"><LogOut size={16} aria-hidden />Log out</button></form>
      </section>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <Panel icon={KeyRound} title="Password"><div className="p-6"><PasswordForm /></div></Panel>
        <Panel icon={HardDrive} title="Google Drive" end={features.googleLive && g && <span className="badge badge-ok">Connected</span>}>
          <div className="space-y-4 p-6">
            {google && <p className="note" role="status">{GOOGLE[google] ?? "Google Drive wasn't connected. Try again."}</p>}
            {!features.googleLive ? <p className="text-muted">Not available on this server.</p> : g ? (
              <form action="/api/google/disconnect" method="post" className="flex flex-wrap items-center justify-between gap-3"><span>Connected{g.email ? ` as ${g.email}` : ""}</span><button className="btn btn-outline btn-sm">Disconnect</button></form>
            ) : (<>
              <p>Printloom only sees the files it creates.</p>
              <a href="/api/google/connect" className="btn btn-primary">Connect</a>
            </>)}
          </div>
        </Panel>
      </div>
    </div>
  );
}

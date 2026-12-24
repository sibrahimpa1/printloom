import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getAccount } from "@/lib/billing/entitlements";
import { DemoData } from "./demo-data";
import { Shell } from "./shell";

export async function AppShell({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const { creditsLeft } = await getAccount(user);
  return (
    <Shell admin={user.role === "admin"} tools={<><DemoData /><Link href="/app/billing" className="tabular-nums hover:underline">{creditsLeft} {creditsLeft === 1 ? "credit" : "credits"}</Link></>}>
      {children}
    </Shell>
  );
}

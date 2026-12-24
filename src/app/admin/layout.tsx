import { requireAdmin } from "@/lib/auth/session";
import { AppShell } from "@/components/app-shell";
import { AdminNav } from "@/components/admin-nav";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return <AppShell><AdminNav />{children}</AppShell>;
}

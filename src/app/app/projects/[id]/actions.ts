"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getOwnedProject, startGeneration } from "@/lib/projects";

export async function retryAction(form: FormData) {
  const user = await requireUser();
  const p = await getOwnedProject(user, String(form.get("id")));
  if (!p?.params) redirect("/app/new");
  const id = await startGeneration(user, p.params);
  redirect(`/app/projects/${id}`);
}

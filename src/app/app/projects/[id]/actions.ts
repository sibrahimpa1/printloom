"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getOwnedProject, startGeneration, UserFacingError } from "@/lib/projects";
import { OutOfCreditsError } from "@/lib/billing/entitlements";

export async function retryAction(form: FormData) {
  const user = await requireUser();
  const p = await getOwnedProject(user, String(form.get("id")));
  if (!p?.params) redirect("/app/new");
  let id: string;
  try {
    id = await startGeneration(user, p.params);
  } catch (e) {
    if (e instanceof OutOfCreditsError || e instanceof UserFacingError) redirect(`/app/new?category=${encodeURIComponent(p.categorySlug)}`);
    throw e;
  }
  redirect(`/app/projects/${id}`);
}

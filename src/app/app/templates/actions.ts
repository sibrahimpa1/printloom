"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { copyTemplate } from "@/lib/templates";
import { UserFacingError } from "@/lib/projects";

export async function copyTemplateAction(form: FormData) {
  const user = await requireUser();
  let id: string;
  try {
    id = await copyTemplate(user, String(form.get("id")));
  } catch (e) {
    if (e instanceof UserFacingError) redirect(`/pricing?reason=premium-template`);
    throw e;
  }
  redirect(`/app/projects/${id}`);
}

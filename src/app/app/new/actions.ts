"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { startGeneration, UserFacingError } from "@/lib/projects";
import { OutOfCreditsError } from "@/lib/billing/entitlements";

export async function generateAction(_: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const user = await requireUser();
  let id: string;
  try {
    id = await startGeneration(user, Object.fromEntries(form.entries()));
  } catch (e) {
    if (e instanceof OutOfCreditsError || e instanceof UserFacingError) return { error: e.message };
    console.error(e);
    return { error: "Something went wrong starting the generation. Please try again." };
  }
  redirect(`/app/projects/${id}`);
}

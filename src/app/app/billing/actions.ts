"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { features } from "@/lib/env";
import { createCheckoutSession, createPortalSession } from "@/lib/billing/stripe";
import { startDemoSubscription, setDemoCancel, endDemoNow } from "@/lib/billing/demo";
import { logActivity } from "@/lib/activity";

export async function checkoutAction(form: FormData) {
  const user = await requireUser();
  const plan = form.get("plan") === "pro" ? "pro" : "creator";
  const interval = form.get("interval") === "year" ? "year" : "month";
  if (features.stripeLive) {
    const url = await createCheckoutSession(user, plan, interval);
    await logActivity(user.id, "billing.checkout_started", { plan, interval });
    redirect(url);
  }
  if (!features.demoBilling) redirect("/pricing?checkout=unavailable");
  await startDemoSubscription(user.id, plan, interval);
  await logActivity(user.id, "billing.demo_subscribed", { plan, interval });
  redirect("/app/billing?checkout=success");
}

export async function portalAction() {
  const user = await requireUser();
  if (!features.stripeLive) redirect("/app/billing#manage");
  redirect(await createPortalSession(user));
}

export async function demoCancelAction(form: FormData) {
  const user = await requireUser();
  const mode = String(form.get("mode"));
  if (!features.demoBilling || !["now", "cancel", "resume"].includes(mode)) return;
  if (mode === "now") await endDemoNow(user.id);
  else await setDemoCancel(user.id, mode === "cancel");
  await logActivity(user.id, `billing.demo_${mode}`, {});
  revalidatePath("/app/billing");
}

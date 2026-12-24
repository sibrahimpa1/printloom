import { features } from "@/lib/env";

export const REPO = "https://github.com/sibrahimpa1/printloom";

/** Quiet marker while the app runs on sample content or simulated billing. */
export function DemoData() {
  if (features.aiLive && !features.demoBilling) return null;
  return <DemoTag />;
}

export const DemoTag = () => <a href={REPO} className="badge badge-brand hover:underline">Demo data</a>;

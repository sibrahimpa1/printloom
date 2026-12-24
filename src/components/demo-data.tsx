import { features } from "@/lib/env";

export const REPO = "https://github.com/sibrahimpa1/printloom";

/** Quiet marker while the app runs on sample content or simulated billing. */
export function DemoData() {
  if (features.aiLive && !features.demoBilling) return null;
  return <a href={REPO} className="tag hover:underline">Demo data</a>;
}

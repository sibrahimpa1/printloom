"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";

const STEPS = ["Reading your brief", "Outlining the pages", "Writing the content", "Laying out the design", "Final touches"];

export function Generating({ projectId, title, kind }: { projectId: string; title: string; kind: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [status, setStatus] = useState("queued");
  useEffect(() => {
    const tick = setInterval(() => setStep((s) => Math.min(STEPS.length - 1, s + 1)), 4000);
    const poll = setInterval(async () => {
      const res = await fetch(`/api/projects/${projectId}`, { cache: "no-store" });
      if (!res.ok) return;
      const j = await res.json();
      setStatus(j.status);
      if (j.status === "ready" || j.status === "failed") {
        clearInterval(poll);
        router.refresh();
      }
    }, 1500);
    return () => { clearInterval(tick); clearInterval(poll); };
  }, [projectId, router]);
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center px-5 text-center">
      <div className="relative mb-8 grid size-20 place-items-center rounded-3xl bg-ink text-coral shadow-xl">
        <Sparkles className="animate-pulse" size={30} />
        <span className="absolute inset-0 animate-ping rounded-3xl bg-brand/20" />
      </div>
      <p className="text-sm font-semibold uppercase tracking-wider text-brand">{status === "queued" ? "In the queue" : "Generating"} {kind}</p>
      <h1 className="display mt-2 max-w-xl text-3xl font-semibold">{title}</h1>
      <ol className="mt-8 space-y-2 text-left text-sm">
        {STEPS.map((s, i) => (
          <li key={s} className={`flex items-center gap-2 ${i <= step ? "text-ink" : "text-muted/60"}`}>
            <span className={`size-2 rounded-full ${i < step ? "bg-mint" : i === step ? "animate-pulse bg-brand" : "bg-line"}`} /> {s}
          </li>
        ))}
      </ol>
      <p className="mt-8 max-w-sm text-xs text-muted">This runs in the background — feel free to leave; your product will be waiting on the dashboard.</p>
    </div>
  );
}

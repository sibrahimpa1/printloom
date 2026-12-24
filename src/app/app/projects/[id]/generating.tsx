"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { WandSparkles } from "lucide-react";

export function Generating({ projectId, title }: { projectId: string; title: string }) {
  const router = useRouter();
  const [status, setStatus] = useState("queued");
  useEffect(() => {
    const poll = setInterval(async () => {
      const res = await fetch(`/api/projects/${projectId}`, { cache: "no-store" }).catch(() => null);
      if (!res?.ok) return;
      const j = await res.json();
      setStatus(j.status);
      if (j.status === "ready" || j.status === "failed") {
        clearInterval(poll);
        router.refresh();
      }
    }, 1200);
    return () => clearInterval(poll);
  }, [projectId, router]);
  return (
    <div className="card stage mx-auto mt-6 grid max-w-xl justify-items-center gap-5 !py-14 text-center md:mt-14">
      <span className="coin coin-solid !size-14 !rounded-2xl"><WandSparkles size={24} aria-hidden /></span>
      <h1 className="title">{title}</h1>
      <div className="waiting w-64" role="progressbar" aria-label="Making the product" />
      <p role="status">{status === "queued" ? "In the queue" : "Writing and laying out"}</p>
      <p className="text-muted">You can leave this page. It will be in Products when it is done.</p>
    </div>
  );
}

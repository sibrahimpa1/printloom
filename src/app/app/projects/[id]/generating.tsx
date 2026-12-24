"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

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
    <div className="page-pad max-w-xl space-y-4">
      <h1 className="title">{title}</h1>
      <progress className="progress" aria-label="Making the product" />
      <p role="status">{status === "queued" ? "In the queue" : "Writing and laying out"}</p>
      <p className="text-muted">You can leave this page. It will be in Products when it is done.</p>
    </div>
  );
}

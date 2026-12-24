"use client";

import Link from "next/link";

export default function Failed({ reset }: { reset: () => void }) {
  return (
    <div className="page-pad max-w-md space-y-4" role="alert">
      <h1 className="title">This page didn&apos;t load</h1>
      <div className="flex gap-2"><button type="button" className="btn btn-primary" onClick={reset}>Try again</button><Link href="/app" className="btn btn-outline">Products</Link></div>
    </div>
  );
}

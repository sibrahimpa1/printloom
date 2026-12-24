"use client";

import Link from "next/link";
import { CircleAlert } from "lucide-react";

export default function Failed({ reset }: { reset: () => void }) {
  return (
    <div className="p-4">
      <div className="card mx-auto mt-10 grid max-w-md justify-items-center gap-5 !py-14 text-center" role="alert">
        <span className="coin coin-alert !size-14 !rounded-2xl"><CircleAlert size={24} aria-hidden /></span>
        <h1 className="title">This page didn&apos;t load</h1>
        <div className="flex gap-2"><button type="button" className="btn btn-primary" onClick={reset}>Try again</button><Link href="/app" className="btn btn-outline">Products</Link></div>
      </div>
    </div>
  );
}

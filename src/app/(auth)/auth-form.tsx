"use client";

import { useActionState } from "react";
import Link from "next/link";
import { loginAction, signupAction, type AuthState } from "./actions";

export function AuthForm({ mode, next }: { mode: "login" | "signup"; next?: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(mode === "login" ? loginAction : signupAction, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? "/app"} />
      {mode === "signup" && (
        <div>
          <label className="label" htmlFor="name">Your name</label>
          <input className="input" id="name" name="name" autoComplete="name" placeholder="Alex Morgan" />
        </div>
      )}
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input className="input" id="email" name="email" type="email" required autoComplete="email" defaultValue={state.email} placeholder="you@example.com" />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input className="input" id="password" name="password" type="password" required autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder={mode === "signup" ? "At least 10 characters, with a number" : ""} />
      </div>
      {state.error && <p className="rounded-lg bg-coral-50 px-3 py-2 text-sm text-[#b4462b]" role="alert">{state.error}</p>}
      <button className="btn btn-primary w-full" disabled={pending}>{pending ? "Please wait…" : mode === "login" ? "Log in" : "Create free account"}</button>
      <p className="text-center text-sm text-muted">
        {mode === "login" ? <>New to Printloom? <Link className="font-semibold text-brand" href={`/signup${next ? `?next=${encodeURIComponent(next)}` : ""}`}>Create an account</Link></> : <>Already have an account? <Link className="font-semibold text-brand" href="/login">Log in</Link></>}
      </p>
    </form>
  );
}

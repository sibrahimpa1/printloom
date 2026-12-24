"use client";

import { useActionState } from "react";
import Link from "next/link";
import { loginAction, signupAction, type AuthState } from "./actions";

export function AuthForm({ mode, next }: { mode: "login" | "signup"; next?: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(mode === "login" ? loginAction : signupAction, {});
  const other = mode === "login" ? "/signup" : "/login";
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? "/app"} />
      {mode === "signup" && <div><label className="label" htmlFor="name">Name</label><input className="input" id="name" name="name" autoComplete="name" maxLength={80} /></div>}
      <div><label className="label" htmlFor="email">Email</label><input className="input" id="email" name="email" type="email" required autoComplete="email" defaultValue={state.email} /></div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input className="input" id="password" name="password" type="password" required autoComplete={mode === "login" ? "current-password" : "new-password"} aria-describedby={mode === "signup" ? "password-rule" : undefined} />
        {mode === "signup" && <p id="password-rule" className="mt-1 text-[13px] text-muted">10 characters or more, with a number</p>}
      </div>
      {state.error && <p className="note note-alert" role="alert">{state.error}</p>}
      <button className="btn btn-primary w-full" disabled={pending}>{mode === "login" ? "Log in" : "Create account"}</button>
      <Link className="link block text-center" href={`${other}${next ? `?next=${encodeURIComponent(next)}` : ""}`}>{mode === "login" ? "Create an account" : "Log in instead"}</Link>
    </form>
  );
}

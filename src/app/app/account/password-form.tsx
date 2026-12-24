"use client";

import { useActionState } from "react";
import { changePasswordAction, type PasswordState } from "./actions";

export function PasswordForm() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changePasswordAction, {});
  return (
    <form action={action} className="max-w-sm space-y-3">
      <div><label className="label" htmlFor="current">Current password</label><input id="current" name="current" type="password" required autoComplete="current-password" className="input" /></div>
      <div><label className="label" htmlFor="next">New password</label><input id="next" name="next" type="password" required autoComplete="new-password" className="input" /></div>
      {state.error && <p role="alert" className="note note-alert">{state.error}</p>}
      {state.done && <p role="status" className="note">Password changed. Other devices were signed out.</p>}
      <button className="btn btn-outline" disabled={pending}>Change password</button>
    </form>
  );
}

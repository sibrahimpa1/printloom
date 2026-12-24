"use client";

import { useId } from "react";

/** A label tied to its control, whatever the control is. */
export function Field({ label, children }: { label: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return <div><label className="label" htmlFor={id}>{label}</label>{children(id)}</div>;
}

export function Range({ label, unit = "", onValue, ...rest }: { label: string; unit?: string; value: number; min: number; max: number; step?: number; onValue: (n: number) => void }) {
  return (
    <Field label={label}>{(id) => (
      <div className="flex items-center gap-3">
        <input id={id} type="range" className="range min-w-0" {...rest} onChange={(e) => onValue(Number(e.target.value))} />
        <span className="w-14 shrink-0 text-right text-[13px] tabular-nums">{rest.value}{unit}</span>
      </div>
    )}</Field>
  );
}

export function Choice<T extends string>({ label, value, options, onChoose }: { label: string; value: T; options: [T, string][]; onChoose: (v: T) => void }) {
  return <Field label={label}>{(id) => <select id={id} className="input" value={value} onChange={(e) => onChoose(e.target.value as T)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>;
}

export function Text({ label, value, onText, long, ...rest }: { label: string; value: string; onText: (v: string) => void; long?: number } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <Field label={label}>{(id) => (long
      ? <textarea id={id} className="input block" rows={long} value={value} onChange={(e) => onText(e.target.value)} />
      : <input id={id} type="text" className="input" value={value} onChange={(e) => onText(e.target.value)} {...rest} />)}
    </Field>
  );
}

export function IconButton({ label, children, ...p }: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className="btn btn-ghost btn-icon" aria-label={label} title={label} {...p}>{children}</button>;
}

export const Problem = ({ children }: { children: React.ReactNode }) => <p role="alert" className="note note-alert">{children}</p>;

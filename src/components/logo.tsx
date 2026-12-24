import { useId } from "react";

/** A sheet coming off the stack. */
export function LogoMark({ size = 36 }: { size?: number }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs><linearGradient id={id} x2="1" y2="1"><stop stopColor="#7c3aed" /><stop offset="1" stopColor="#ec4899" /></linearGradient></defs>
      <rect width="32" height="32" rx="10" fill={`url(#${id})`} />
      <rect x="12" y="7" width="13" height="16" rx="2.5" fill="#fff" opacity=".45" />
      <rect x="7" y="9.5" width="13" height="16" rx="2.5" fill="#fff" />
      <path d="M10 14.5h7M10 17.5h7M10 20.5h4" stroke="#8b32dd" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function Logo() {
  return <span className="inline-flex items-center gap-2.5 text-[17px] font-semibold tracking-tight"><LogoMark />Printloom</span>;
}

/** Printloom mark: three warp threads with a woven weft forming a page fold. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="9" fill="#17172b" />
      <path d="M9 7v18M16 7v18M23 7v11" stroke="#5b4bdb" strokeWidth="3" strokeLinecap="round" />
      <path d="M6.5 12.5h19" stroke="#fbf8f3" strokeWidth="3" strokeLinecap="round" />
      <path d="M6.5 18.5h11" stroke="#ff7a59" strokeWidth="3" strokeLinecap="round" />
      <path d="M23 18l3 3h-3z" fill="#ff7a59" />
    </svg>
  );
}

export function Logo({ size = 28, dark = false }: { size?: number; dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark size={size} />
      <span className={`display text-[1.35rem] font-semibold ${dark ? "text-white" : "text-ink"}`}>Printloom</span>
    </span>
  );
}

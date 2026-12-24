/** Two sheets out of register: the second ink never lands quite where the first did. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M3 3h20v20H3z" fill="#c9b6f3" />
      <path d="M9 9h20v20H9z" fill="#5a2ad1" />
      <path d="M14 14h10M14 19h10M14 24h6" stroke="#fff" strokeWidth="2" />
    </svg>
  );
}

export function Logo({ size = 26 }: { size?: number }) {
  return <span className="inline-flex items-center gap-2 font-display text-[22px] leading-none text-brand"><LogoMark size={size} />Printloom</span>;
}

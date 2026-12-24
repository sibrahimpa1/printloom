import Link from "next/link";

/** A filter kept in the address, so it survives reload and can be shared. */
export function Choices({ label, value, options }: { label: string; value: string; options: { value: string; label: string; href: string }[] }) {
  return (
    <div className="max-w-full overflow-x-auto"><div className="seg !max-w-none" role="group" aria-label={label}>
      {options.map((o) => <Link key={o.value} href={o.href} aria-current={o.value === value ? "page" : undefined}>{o.label}</Link>)}
    </div></div>
  );
}

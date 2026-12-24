import { useSyncExternalStore } from "react";

/**
 * Addresses live after the # so that every page opens from a direct link on a static host.
 * Also stands in for next/link and next/navigation, with only what the app's screens use.
 */
const read = () => (location.hash.startsWith("#/") ? location.hash.slice(1) : "/");
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
let version = 0;
addEventListener("hashchange", () => { scrollTo(0, 0); tell(); });

const subscribe = (l: () => void) => { listeners.add(l); return () => void listeners.delete(l); };
export const useAddress = () => new URL(useSyncExternalStore(subscribe, read), "http://demo");
/** Changes whenever a screen asks for fresh data. */
export const useVersion = () => useSyncExternalStore(subscribe, () => version);

export const go = (path: string) => { location.hash = path; };
export const replace = (path: string) => { history.replaceState(null, "", `#${path}`); tell(); };

const router = { push: go, replace, refresh: () => { version++; tell(); } };
export const useRouter = () => router;
export const usePathname = () => useAddress().pathname;

export default function Link({ href, ...rest }: React.ComponentProps<"a"> & { href: string }) {
  return <a href={`#${href}`} {...rest} />;
}

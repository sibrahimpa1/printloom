import { demoProducts, templateLibrary, type TemplateSeed } from "../src/lib/demo-data";
import type { DocSpec } from "../src/lib/doc/types";
import { fileSlug } from "../src/lib/project-rules";
import type { Store } from "./store";

/** Raise when the demo products change: a returning visitor then gets the new ones. */
const SEED = 1;
/** The first screen: a product whose print check has something to say. */
export const FIRST = "quiet-weekend-workbook";

let library: TemplateSeed[] | undefined;
/** Featured first, then in the order they were added, as the server lists them. */
export const templates = () => (library ??= templateLibrary().sort((a, b) => Number(b.featured) - Number(a.featured)));

export async function seed(store: Store, always = false) {
  if (!always && (await store.get("meta", "seed"))?.value === SEED) return;
  await store.clear();
  const bySlug = new Map(templates().map((t) => [t.slug, t]));
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  for (const p of demoProducts((slug) => bySlug.get(slug)!.spec)) {
    const t = bySlug.get(p.template)!, id = fileSlug(p.title);
    const editorState = id === FIRST ? { mode: "check", pageId: (p.spec as DocSpec).pages[2].id } : null;
    await store.put("projects", { id, kind: t.kind, categorySlug: t.categorySlug, title: p.title, status: "ready", spec: p.spec, version: p.version, editorState, updatedAt: ago(p.minutesAgo), deletedAt: null });
    for (const v of p.versions) await store.put("versions", { id: crypto.randomUUID(), projectId: id, number: v.number, name: v.name ?? null, spec: v.spec, createdAt: ago(v.minutesAgo) });
  }
  await store.put("meta", { id: "seed", value: SEED });
}

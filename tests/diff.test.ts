import { describe, expect, it } from "vitest";
import { bringBack, diffDocuments, diffWords, mergeDocuments, same } from "@/lib/doc/diff";
import { diffSheets, mergeSheets } from "@/lib/sheet/diff";
import type { Block, DocSpec } from "@/lib/doc/types";
import type { SheetSpec } from "@/lib/sheet/types";
import { doc } from "./helpers";

const p = (id: string, text: string): Block => ({ id, type: "paragraph", text });
const edit = (s: DocSpec, fn: (s: DocSpec) => void) => { const c = structuredClone(s); fn(c); return c; };
const base = doc([], { pages: [{ id: "p1", layout: "cover", blocks: [p("a", "Slow mornings"), p("b", "For busy people")] }, { id: "p2", layout: "standard", blocks: [p("c", "One"), p("d", "Two"), p("e", "Three")] }] });
const text = (s: DocSpec, id: string) => (s.pages.flatMap((x) => x.blocks).find((b) => b.id === id) as { text: string } | undefined)?.text;

describe("comparing versions", () => {
  it("shows which words changed", () => {
    expect(diffWords("A calm morning plan", "A calm evening plan")).toEqual([{ text: "A calm ", op: "same" }, { text: "morning", op: "del" }, { text: "evening", op: "add" }, { text: " plan", op: "same" }]);
    const w = diffWords("a b c", "b c d");
    expect(w.filter((x) => x.op !== "add").map((x) => x.text).join("")).toBe("a b c");
    expect(w.filter((x) => x.op !== "del").map((x) => x.text).join("")).toBe("b c d");
  });

  it("gathers changed words into runs, and shows a rewrite as old text then new", () => {
    expect(diffWords("Meet us at the old mill by noon on Sunday", "Meet us in our new barn by noon on Sunday")).toEqual([
      { text: "Meet us ", op: "same" }, { text: "at the old mill", op: "del" }, { text: "in our new barn", op: "add" }, { text: " by noon on Sunday", op: "same" },
    ]);
    expect(diffWords("Work through one section at a time", "Skip whatever does not help at all")).toEqual([{ text: "Work through one section at a time", op: "del" }, { text: "Skip whatever does not help at all", op: "add" }]);
  });

  it("tells added, removed, changed and moved apart", () => {
    const now = edit(base, (s) => {
      s.pages[0].blocks[0] = p("a", "Slow evenings");
      s.pages[1].blocks = [p("e", "Three"), p("c", "One"), p("n", "New")];
      s.pages.push({ id: "p3", layout: "standard", blocks: [] });
      s.theme.headingFont = "Lora";
    });
    const d = diffDocuments(base, now);
    expect(d.pages.map((x) => [x.id, x.change])).toEqual([["p1", "changed"], ["p2", "changed"], ["p3", "added"]]);
    expect(d.pages[1].blocks.map((b) => [b.id, b.change])).toEqual([["d", "removed"], ["c", "moved"], ["n", "added"]]);
    expect(d.design).toEqual([`Heading font: ${base.theme.headingFont} → Lora`]);
    expect(diffDocuments(base, structuredClone(base)).count).toBe(0);
  });

  it("ignores key order, which Postgres changes", () => {
    expect(same({ a: 1, b: [{ c: 2, d: undefined }] }, { b: [{ c: 2 }], a: 1 })).toBe(true);
  });

  it("brings back one block without touching later work", () => {
    const now = edit(base, (s) => { s.pages[1].blocks = [p("c", "One, edited"), p("e", "Three")]; });
    const back = bringBack(now, base, { pageId: "p2", blockId: "d" });
    expect(back.pages[1].blocks.map((b) => b.id)).toEqual(["c", "d", "e"]);
    expect(text(back, "c")).toBe("One, edited");
    const noPage = edit(base, (s) => { s.pages.splice(0, 1); });
    expect(bringBack(noPage, base, { pageId: "p1" }).pages.map((x) => x.id)).toEqual(["p1", "p2"]);
  });
});

describe("two tabs, one product", () => {
  it("keeps both sides' work when they touched different things", () => {
    const mine = edit(base, (s) => { s.pages[1].blocks[0] = p("c", "One (mine)"); s.pages[1].blocks.push(p("m", "Mine")); });
    const theirs = edit(base, (s) => { s.pages[0].blocks[0] = p("a", "Slow evenings (theirs)"); s.pages[1].blocks = s.pages[1].blocks.filter((b) => b.id !== "e"); s.theme.radius = 1; });
    const m = mergeDocuments(base, mine, theirs);
    expect(m.conflicts).toEqual([]);
    expect(text(m.spec, "a")).toBe("Slow evenings (theirs)");
    expect(text(m.spec, "c")).toBe("One (mine)");
    expect(m.spec.pages[1].blocks.map((b) => b.id)).toEqual(["c", "d", "m"]);
    expect(m.spec.theme.radius).toBe(1);
  });

  it("names what both sides changed, and never drops an edit", () => {
    const mine = edit(base, (s) => { s.pages[1].blocks[0] = p("c", "Mine"); s.pages[1].blocks[1] = p("d", "Edited here"); });
    const theirs = edit(base, (s) => { s.pages[1].blocks[0] = p("c", "Theirs"); s.pages[1].blocks.splice(1, 1); });
    const m = mergeDocuments(base, mine, theirs);
    expect(m.conflicts).toEqual(["Paragraph"]);
    expect(text(m.spec, "c")).toBe("Mine");
    expect(text(m.spec, "d")).toBe("Edited here");
  });

  it("merges spreadsheets cell by cell", () => {
    const sheet = (rows: (number | null)[][]): SheetSpec => ({ version: 1, kind: "spreadsheet", title: "T", category: "budget", blueprint: "x", currency: "USD", theme: { primary: "#111111", accent: "#111111", surface: "#ffffff", font: "Arial" }, sheets: [{ name: "S", colWidths: [9, 9], merges: [], validations: [], conditional: [], charts: [], rows: rows.map((r) => r.map((v) => ({ v }))) }] });
    const m = mergeSheets(sheet([[1, 2], [3, 4]]), sheet([[10, 2], [3, 40]]), sheet([[1, 20], [3, 44]]));
    expect(m.spec.sheets[0].rows.map((r) => r.map((c) => c!.v))).toEqual([[10, 20], [3, 40]]);
    expect(m.conflicts).toEqual(["S!B2"]);
    expect(diffSheets(sheet([[1, 2]]), sheet([[1, 5]])).cells).toEqual([{ sheet: "S", col: 1, row: 0, address: "B1", before: "2", after: "5" }]);
  });
});

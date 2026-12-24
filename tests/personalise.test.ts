import { afterAll, describe, expect, it } from "vitest";
import { CsvError, fileNames, matchColumns, parseCsv, personalise, rowValues } from "@/lib/doc/personalise";
import { fillDocument, variablesUsed } from "@/lib/doc/text";
import { overflowing } from "@/lib/doc/measure";
import { renderDocHtml } from "@/lib/doc/render-html";
import { closeBrowser } from "@/lib/export/pdf";
import { withLayout } from "@/lib/export/measure";
import { chromeUp, doc } from "./helpers";

afterAll(closeBrowser);

describe("customer lists", () => {
  it("reads what spreadsheets export", () => {
    expect(parseCsv(`\uFEFFName,Note\r\n"Lee, Ana","Says ""hi""\nand bye"\r\n\r\nBo,\r\n`)).toEqual({ headers: ["Name", "Note"], rows: [["Lee, Ana", `Says "hi"\nand bye`], ["Bo", ""]] });
    expect(parseCsv("Name;City\nŽana;Zenica, BiH").rows).toEqual([["Žana", "Zenica, BiH"]]);
    expect(parseCsv("Name\tCity\nAna\tOslo").headers).toEqual(["Name", "City"]);
    expect(parseCsv("A,B,C\n1").rows).toEqual([["1", "", ""]]);
  });
  it("explains what is wrong with a bad list", () => {
    expect(() => parseCsv(`Name\n"Ana`)).toThrow(CsvError);
    expect(() => parseCsv("Name")).toThrow("at least one customer");
    expect(() => parseCsv("Name\n" + "x\n".repeat(501))).toThrow("501 rows");
  });
  it("matches columns to variables, exact names first", () => {
    expect(matchColumns(["name", "date"], ["Wedding date", "Partner name", "Name"])).toEqual({ name: 2, date: 0 });
    expect(matchColumns(["city"], ["Név", ""])).toEqual({});
    const table = parseCsv("First name,City\nAna,Oslo");
    expect(rowValues(table, matchColumns(["first_name", "city"], table.headers), 0)).toEqual({ first_name: "Ana", city: "Oslo" });
  });
  it("names files safely and never twice", () => {
    expect(fileNames("{{Name}} invite", [{ name: "Ana" }, { name: "ANA" }, { name: "../../etc" }, { name: "Žoë" }, { name: "" }])).toEqual(["ana-invite", "ana-invite-2", "etc-invite", "zoe-invite", "invite"]);
    expect(new Set(fileNames("{{n}}", [{ n: "a" }, { n: "a-2" }, { n: "a" }, { n: "a" }])).size).toBe(4);
  });
});

describe("filling variables", () => {
  const spec = doc([{ id: "h", type: "heading", level: 1, text: "Hello {{ First Name }}" }, { id: "t", type: "table", columns: ["{{city}}"], rows: [["{{first_name}}"]] }]);
  it("treats {{First Name}} and {{first_name}} as one variable, everywhere in the document", () => {
    expect(variablesUsed(spec)).toEqual(["first_name", "city"]);
    expect(JSON.stringify(fillDocument(spec, { first_name: "Ana", city: "Oslo" }).pages)).not.toContain("{{");
    expect(variablesUsed(fillDocument(spec, { constructor: "x" } as never))).toHaveLength(2);
  });
  it("prints a customer's value as text, never as markup", () => {
    expect(renderDocHtml(fillDocument(spec, { first_name: "<script>x</script>", city: "$&" }), { mode: "print" })).not.toContain("<script");
    expect(JSON.stringify(fillDocument(spec, { city: "$&" }).pages)).toContain("$&");
  });

  it("shrinks only for the names that need it, and flags what can't be saved", async (ctx) => {
    if (!chromeUp()) ctx.skip();
    const card = doc([], { pages: [{ id: "p1", layout: "centered", blocks: [{ id: "h", type: "heading", level: 1, text: "{{name}}" }] }, { id: "p2", layout: "standard", blocks: [{ id: "b", type: "paragraph", text: "See you there." }] }] });
    await withLayout(card, new Map(), async (measure) => {
      expect(await personalise(card, { name: "Ana" }, measure)).toMatchObject({ status: "ok", note: null });
      const long = await personalise(card, { name: "Wolfeschlegelsteinhausenbergerdorff" }, measure);
      expect(long.status).toBe("shrunk");
      expect(long.spec.pages[0].fit).toBeLessThan(1);
      expect(long.spec.pages[1].fit).toBeUndefined();
      expect((await measure(long.spec)).flatMap(overflowing)).toEqual([]);
      expect(await personalise(card, { name: "W".repeat(120) }, measure)).toMatchObject({ status: "problem", note: "Too long to fit" });
      expect(await personalise(card, { name: "  " }, measure)).toMatchObject({ status: "problem", note: "No name" });
    });
  });
});

import { z } from "zod";
import { docSpecSchema, type DocSpec } from "./doc/types";
import { slugName, storable } from "./names";
import { sheetSpecSchema, type SheetSpec } from "./sheet/types";

/** Rules for saving and versioning a product that need no database. The API routes and the static demo both use them. */

export type Kind = "document" | "spreadsheet";

/** Earlier states are kept at most once in this many minutes, and this many of them. */
export const AUTO_EVERY_MINUTES = 10;
export const KEEP_AUTOMATIC = 40;
export const MAX_NAMED = 60;
export const MAX_SPEC_BYTES = 3_000_000;
export const TOO_MANY_NAMED = `This product has ${MAX_NAMED} named versions already.`;

/** Editor position ("continue where you left off"). Bounded, because it is stored as sent. */
export const editorStateSchema = z.record(z.string().max(30), z.union([z.string().max(100), z.number(), z.boolean(), z.null()])).refine((o) => Object.keys(o).length <= 12).transform(storable);

export const patchSchema = z.object({
  version: z.number().int().min(1),
  title: z.string().trim().min(1).max(200).optional(),
  spec: z.unknown().optional(),
  editorState: editorStateSchema.optional(),
});
export const nameSchema = z.object({ name: z.string().trim().min(1).max(80) });

export function validateSpec(kind: Kind, input: unknown): DocSpec | SheetSpec {
  const spec = storable(input);
  return kind === "document" ? docSpecSchema.parse(spec) : sheetSpecSchema.parse(spec);
}

/** Why a spec was refused, in the form the editor gets it. */
export function refusedSpec(e: unknown) {
  const issue = e instanceof z.ZodError ? e.issues[0] : null;
  return { error: "Invalid document structure", at: issue?.path.join("."), reason: issue?.message };
}

/** A product always has a name in the list, also while its title box is empty. */
export const savedTitle = (title: string | undefined, spec: unknown, current: string) => storable((title?.trim() || (spec as { title?: string } | undefined)?.title?.trim() || current).slice(0, 200));
export const copyTitle = (title: string) => `${title.slice(0, 190)} (copy)`;

export const fileSlug = (title: string) => slugName(title, 60) || "printloom";
export const FILE_TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;

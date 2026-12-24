import { getCategory, type CategoryDef } from "../catalog";
import { generateParamsSchema, type GenerateParams } from "./schemas";

/** An error whose message is written for the customer. */
export class UserFacingError extends Error {}

/** Read the "New product" form, or say what is wrong with it. */
export function readBrief(input: unknown): { params: GenerateParams; category: CategoryDef } {
  const parsed = generateParamsSchema.safeParse(input);
  if (!parsed.success) throw new UserFacingError("Please check the form: " + parsed.error.issues.map((i) => i.path.join(".") + " " + i.message).join(", "));
  const category = getCategory(parsed.data.category);
  if (!category || category.kind !== parsed.data.kind) throw new UserFacingError("Unknown product category.");
  return { params: parsed.data, category };
}

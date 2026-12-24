import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema, sql } from "@/lib/db";
import { chromePath } from "@/lib/export/pdf";
import { getPreset } from "@/lib/doc/themes";
import type { Block, DocSpec, Theme } from "@/lib/doc/types";

/** CI sets REQUIRE_SERVICES, so a missing database or browser is a failure there and a skip on a laptop. */
const required = () => process.env.REQUIRE_SERVICES === "1";

export async function databaseUp(): Promise<boolean> {
  try {
    await sql`select 1 from users limit 1`;
    return true;
  } catch (e) {
    if (required()) throw e;
    return false;
  }
}

export function chromeUp(): boolean {
  try {
    chromePath();
    return true;
  } catch (e) {
    if (required()) throw e;
    return false;
  }
}

export async function makeUser(over: Partial<typeof schema.users.$inferInsert> = {}) {
  const [u] = await db.insert(schema.users).values({ email: `t-${randomUUID()}@test.local`, passwordHash: "x", ...over }).returning();
  return u;
}
export const dropUser = (id: string) => db.delete(schema.users).where(eq(schema.users.id, id));

export const themeOf = (id: string): Theme => ({ ...getPreset(id).theme });

export function doc(blocks: Block[] = [{ id: "a", type: "paragraph", text: "Hello" }], over: Partial<DocSpec> = {}): DocSpec {
  return { version: 1, kind: "document", title: "Test", category: "ebook", theme: themeOf("minimal"), pages: [{ id: "p1", layout: "standard", blocks }], ...over };
}

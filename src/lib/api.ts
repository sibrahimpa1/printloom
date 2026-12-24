import { NextResponse } from "next/server";
import type { z } from "zod";
import type { User } from "./db/schema";
import type { schema } from "./db";
import { getUser } from "./auth/session";
import { getOwnedProject } from "./projects";
import { storable } from "./names";
import { BodyTooLargeError, readBody } from "./http";

export const fail = (error: string, status: number, more: object = {}) => NextResponse.json({ error, ...more }, { status });

/** The signed-in customer and their finished product, or the response that says why not. */
export async function ownedProject(params: Promise<{ id: string }>): Promise<{ user: User; project: typeof schema.projects.$inferSelect; error?: undefined } | { error: NextResponse }> {
  const user = await getUser();
  if (!user) return { error: fail("Sign in again.", 401) };
  const project = await getOwnedProject(user, (await params).id);
  if (!project || project.status !== "ready" || !project.spec) return { error: fail("Not found", 404) };
  return { user, project };
}

export async function readJson<T>(req: Request, schema: z.ZodType<T>, maxBytes: number): Promise<{ data: T; error?: undefined } | { error: NextResponse }> {
  try {
    const parsed = schema.safeParse(storable(JSON.parse((await readBody(req, maxBytes)).toString("utf8"))));
    if (parsed.success) return { data: parsed.data };
    return { error: fail(parsed.error.issues[0]?.message ?? "Invalid request", 400) };
  } catch (e) {
    return { error: e instanceof BodyTooLargeError ? fail("That is too large.", 413) : fail("Invalid request", 400) };
  }
}

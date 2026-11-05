import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import { env } from "../env";

// Reuse one pool across hot reloads in development.
const g = globalThis as unknown as { __plSql?: ReturnType<typeof postgres> };
export const sql = g.__plSql ?? postgres(env.databaseUrl, { max: 10, onnotice: () => {} });
if (!env.isProd) g.__plSql = sql;

export const db = drizzle(sql, { schema });
export type DB = typeof db;
export { schema };

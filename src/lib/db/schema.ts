import {
  pgTable, text, timestamp, integer, jsonb, boolean, uuid, index, uniqueIndex, numeric, primaryKey,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  name: text("name").notNull().default(""),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["user", "admin"] }).notNull().default("user"),
  stripeCustomerId: text("stripe_customer_id"),
  bonusCredits: integer("bonus_credits").notNull().default(0),
  disabled: boolean("disabled").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
}, (t) => [uniqueIndex("users_email_idx").on(t.email)]);

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), // sha256(token) — the raw token only lives in the cookie
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  userAgent: text("user_agent"),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const subscriptions = pgTable("subscriptions", {
  id: text("id").primaryKey(), // Stripe subscription id (or demo_… in demo billing)
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: text("status").notNull(), // Stripe status: active, trialing, past_due, canceled, …
  plan: text("plan", { enum: ["creator", "pro"] }).notNull(),
  interval: text("interval", { enum: ["month", "year"] }).notNull(),
  priceId: text("price_id"),
  amountCents: integer("amount_cents").notNull().default(0),
  currentPeriodStart: timestamp("current_period_start", { withTimezone: true }).notNull(),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }).notNull(),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  demo: boolean("demo").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("subscriptions_user_idx").on(t.userId)]);

/**
 * Stripe events. A row is claimed before the handler runs and marked processed after,
 * so a crash in between leaves a claim that expires instead of a lost event.
 */
export const stripeEvents = pgTable("stripe_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  claimedAt: timestamp("claimed_at", { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
});

/** Fixed-window counters, updated with one atomic upsert. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
  count: integer("count").notNull().default(0),
});

export const categories = pgTable("categories", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["document", "spreadsheet"] }).notNull(),
  description: text("description").notNull().default(""),
  icon: text("icon").notNull().default("file"),
  enabled: boolean("enabled").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["document", "spreadsheet"] }).notNull(),
  categorySlug: text("category_slug").notNull(),
  title: text("title").notNull(),
  status: text("status", { enum: ["queued", "generating", "ready", "failed"] }).notNull().default("ready"),
  error: text("error"),
  spec: jsonb("spec"),
  params: jsonb("params"),
  editorState: jsonb("editor_state"),
  version: integer("version").notNull().default(1),
  fromTemplateId: uuid("from_template_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  lastOpenedAt: timestamp("last_opened_at", { withTimezone: true }),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  /** A worker owns a generating project until this time; after it, another worker may take over. */
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  attempts: integer("attempts").notNull().default(0),
}, (t) => [index("projects_user_idx").on(t.userId, t.updatedAt)]);

export const templates = pgTable("templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  categorySlug: text("category_slug").notNull(),
  kind: text("kind", { enum: ["document", "spreadsheet"] }).notNull(),
  spec: jsonb("spec").notNull(),
  premium: boolean("premium").notNull().default(false),
  published: boolean("published").notNull().default(true),
  featured: boolean("featured").notNull().default(false),
  uses: integer("uses").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("templates_slug_idx").on(t.slug)]);

/** Snapshots of a product: taken automatically while it is edited, or named by the customer. */
export const projectVersions = pgTable("project_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  number: integer("number").notNull(),
  /** Null for automatic snapshots. */
  name: text("name"),
  spec: jsonb("spec").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("project_versions_idx").on(t.projectId, t.createdAt)]);

/** One personalised run: a product printed once per row of a customer list. */
export const batches = pgTable("batches", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["queued", "running", "done", "failed", "canceled"] }).notNull().default("queued"),
  /** The product as it was when the run started, so later edits don't mix into it. */
  spec: jsonb("spec").notNull(),
  output: text("output", { enum: ["zip", "pdf", "sheets"] }).notNull(),
  total: integer("total").notNull(),
  error: text("error"),
  attempts: integer("attempts").notNull().default(0),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => [index("batches_project_idx").on(t.projectId, t.createdAt), index("batches_user_idx").on(t.userId, t.status)]);

export const batchItems = pgTable("batch_items", {
  batchId: uuid("batch_id").notNull().references(() => batches.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  values: jsonb("values").$type<Record<string, string>>().notNull(),
  fileName: text("file_name").notNull(),
  status: text("status", { enum: ["waiting", "ok", "shrunk", "problem"] }).notNull().default("waiting"),
  note: text("note"),
}, (t) => [primaryKey({ columns: [t.batchId, t.position] })]);

/** One row per AI generation: credits charged, tokens and cost. */
export const aiUsage = pgTable("ai_usage", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: uuid("project_id"),
  kind: text("kind").notNull(), // document | spreadsheet
  categorySlug: text("category_slug"),
  status: text("status", { enum: ["pending", "succeeded", "failed"] }).notNull().default("pending"),
  credits: integer("credits").notNull(),
  model: text("model"),
  demo: boolean("demo").notNull().default(false),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  costUsd: numeric("cost_usd", { precision: 12, scale: 6 }).notNull().default("0"),
  durationMs: integer("duration_ms"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("ai_usage_user_idx").on(t.userId, t.createdAt), index("ai_usage_created_idx").on(t.createdAt)]);

export const assets = pgTable("assets", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  mime: text("mime").notNull(),
  bytes: integer("bytes").notNull(),
  name: text("name").notNull().default(""),
  width: integer("width"),
  height: integer("height"),
  /** Used by a published template, so any signed-in customer may read it. */
  shared: boolean("shared").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const googleAccounts = pgTable("google_accounts", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  email: text("email"),
  refreshTokenEnc: text("refresh_token_enc").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const activity = pgTable("activity", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id"),
  action: text("action").notNull(),
  detail: jsonb("detail"),
  ip: text("ip"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("activity_created_idx").on(t.createdAt), index("activity_user_idx").on(t.userId, t.action, t.createdAt)]);

export const exportsLog = pgTable("exports", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull(),
  format: text("format").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type Subscription = typeof subscriptions.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Template = typeof templates.$inferSelect;
export type Category = typeof categories.$inferSelect;

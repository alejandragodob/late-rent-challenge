import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * The chasing log: every email to a tenant, who sent it, when, and what it said. Written
 * automatically on Send (channel "rumli"), or by hand for an email sent elsewhere
 * (channel "manual"). There is no separate "ticked" flag: the list reads this log.
 */
export const contacts = sqliteTable("contacts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tenantId: text("tenant_id").notNull(),
  by: text("by").notNull(),
  on: text("on").notNull(), // YYYY-MM-DD
  note: text("note"), // the message body
  createdAt: text("created_at").notNull(),
  tone: text("tone", { enum: ["friendly", "firm", "final"] }),
  subject: text("subject"),
  channel: text("channel", { enum: ["rumli", "manual"] }).notNull().default("rumli"),
});

/** "Remind us on 14 Oct instead": a tenant is parked until a date, by a person. */
export const snoozes = sqliteTable("snoozes", {
  tenantId: text("tenant_id").primaryKey(),
  until: text("until").notNull(), // YYYY-MM-DD
  label: text("label").notNull(),
  by: text("by").notNull(),
  createdAt: text("created_at").notNull(),
});

/** Notes for a colleague on a tenant ("called her, she pays Friday"). */
export const notes = sqliteTable("notes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tenantId: text("tenant_id").notNull(),
  by: text("by").notNull(),
  text: text("text").notNull(),
  createdAt: text("created_at").notNull(),
  /** What the comment is pinned to: "invoice:INV-0862", "payment:P123", "email:5", or "tenant". */
  anchor: text("anchor"),
  /** A reply's thread. */
  parentId: integer("parent_id"),
  resolvedAt: text("resolved_at"),
  resolvedBy: text("resolved_by"),
});

/** "Not theirs": a person ruled out one tenant for an unplaced payment. */
export const paymentRejections = sqliteTable("payment_rejections", {
  paymentId: text("payment_id").notNull(),
  tenantId: text("tenant_id").notNull(),
  by: text("by").notNull(),
  createdAt: text("created_at").notNull(),
});

/** A person's decision on a payment the matcher couldn't place. tenantId null = not rent. */
export const paymentResolutions = sqliteTable("payment_resolutions", {
  paymentId: text("payment_id").primaryKey(),
  tenantId: text("tenant_id"),
  by: text("by").notNull(),
  createdAt: text("created_at").notNull(),
});

/** A person's decision on a suspected duplicate invoice. */
export const invoiceReviews = sqliteTable("invoice_reviews", {
  invoiceId: text("invoice_id").primaryKey(),
  verdict: text("verdict", { enum: ["duplicate", "valid"] }).notNull(),
  by: text("by").notNull(),
  createdAt: text("created_at").notNull(),
});

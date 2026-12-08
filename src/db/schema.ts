import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** Every reminder sent: who, when, to whom. Replaces Sarah's tick box. */
export const contacts = sqliteTable("contacts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tenantId: text("tenant_id").notNull(),
  by: text("by").notNull(),
  on: text("on").notNull(), // YYYY-MM-DD
  note: text("note"),
  createdAt: text("created_at").notNull(),
});

/** One person owns each tenant, so the same person always follows up. */
export const owners = sqliteTable("owners", {
  tenantId: text("tenant_id").primaryKey(),
  owner: text("owner").notNull(),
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

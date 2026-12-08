import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

// libsql ships prebuilt binaries through npm, so `npm install` never needs a compiler.
const client = createClient({ url: `file:${process.env.DB_PATH ?? "late-rent.db"}` });

export const db = drizzle(client, { schema });
export { schema };

// Four small tables, created on first use. In production this would be a Drizzle migration on Postgres.
let ready: Promise<void> | null = null;
export function ensureSchema(): Promise<void> {
  ready ??= client
    .executeMultiple(
      `
      CREATE TABLE IF NOT EXISTS contacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id TEXT NOT NULL, by TEXT NOT NULL, "on" TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS owners (tenant_id TEXT PRIMARY KEY, owner TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS payment_resolutions (
        payment_id TEXT PRIMARY KEY, tenant_id TEXT, by TEXT NOT NULL, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS invoice_reviews (
        invoice_id TEXT PRIMARY KEY, verdict TEXT NOT NULL, by TEXT NOT NULL, created_at TEXT NOT NULL
      );
    `,
    )
    .then(() => undefined);
  return ready;
}

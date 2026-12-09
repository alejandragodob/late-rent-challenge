import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

// libsql ships prebuilt binaries through npm, so `npm install` never needs a compiler.
const client = createClient({ url: `file:${process.env.DB_PATH ?? "late-rent.db"}` });

export const db = drizzle(client, { schema });
export { schema };

// Small tables, created on first use. In production this would be a Drizzle migration on Postgres.
let ready: Promise<void> | null = null;
export function ensureSchema(): Promise<void> {
  ready ??= client
    .executeMultiple(
      `
      CREATE TABLE IF NOT EXISTS contacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id TEXT NOT NULL, by TEXT NOT NULL, "on" TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS snoozes (
        tenant_id TEXT PRIMARY KEY, until TEXT NOT NULL, label TEXT NOT NULL, by TEXT NOT NULL, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id TEXT NOT NULL, by TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS payment_rejections (
        payment_id TEXT NOT NULL, tenant_id TEXT NOT NULL, by TEXT NOT NULL, created_at TEXT NOT NULL,
        PRIMARY KEY (payment_id, tenant_id)
      );
      CREATE TABLE IF NOT EXISTS payment_resolutions (
        payment_id TEXT PRIMARY KEY, tenant_id TEXT, by TEXT NOT NULL, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS invoice_reviews (
        invoice_id TEXT PRIMARY KEY, verdict TEXT NOT NULL, by TEXT NOT NULL, created_at TEXT NOT NULL
      );
    `,
    )
    // Columns added after the first version: add them to an existing database, once.
    .then(async () => {
      const cols = (await client.execute("PRAGMA table_info(contacts)")).rows.map((r) => String(r.name));
      for (const [name, type] of [["tone", "TEXT"], ["subject", "TEXT"], ["channel", "TEXT NOT NULL DEFAULT 'rumli'"]]) {
        if (!cols.includes(name)) await client.execute(`ALTER TABLE contacts ADD COLUMN ${name} ${type}`);
      }
      const noteCols = (await client.execute("PRAGMA table_info(notes)")).rows.map((r) => String(r.name));
      for (const [name, type] of [["anchor", "TEXT"], ["parent_id", "INTEGER"], ["resolved_at", "TEXT"], ["resolved_by", "TEXT"]]) {
        if (!noteCols.includes(name)) await client.execute(`ALTER TABLE notes ADD COLUMN ${name} ${type}`);
      }
    });
  return ready;
}

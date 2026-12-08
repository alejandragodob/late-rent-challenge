import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

const sqlite = new Database(process.env.DB_PATH ?? "late-rent.db");
sqlite.pragma("journal_mode = WAL");

// Four small tables, created on start. In production this would be a Drizzle migration on Postgres.
sqlite.exec(`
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
`);

export const db = drizzle(sqlite, { schema });
export { schema };

import invoicesJson from "../../data/invoices.json";
import paymentsJson from "../../data/payments.json";
import { db, ensureSchema, schema } from "@/db/client";
import { latestBooking, reconcile } from "@/domain/reconcile";
import { buildQueue, type Contact } from "@/domain/queue";
import type { Invoice, Payment } from "@/domain/types";

export const invoices = invoicesJson as Invoice[];
export const payments = paymentsJson as Payment[];
export const TEAM = ["Sarah", "Jonas"] as const;

/** "Today" in the app. The data stops at the last bank booking; ?asOf= lets you move through time. */
export function resolveAsOf(param?: string): string {
  return param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? param : latestBooking(payments);
}

export async function loadContacts(): Promise<Contact[]> {
  await ensureSchema();
  return db.select().from(schema.contacts);
}

/** Everything on the page is derived from source data + human decisions, on every request. */
export async function loadQueue(asOf: string) {
  await ensureSchema();
  const [resolutions, reviews, ownerRows, contacts] = await Promise.all([
    db.select().from(schema.paymentResolutions),
    db.select().from(schema.invoiceReviews),
    db.select().from(schema.owners),
    loadContacts(),
  ]);
  const invoiceReviews = reviews.map((r) => ({ invoiceId: r.invoiceId, verdict: r.verdict }));
  const owners = new Map(ownerRows.map((o) => [o.tenantId, o.owner]));

  const rec = reconcile({ invoices, payments, resolutions, invoiceReviews, asOf });
  const queue = buildQueue({ rec, invoices, contacts, owners });
  return { rec, queue };
}

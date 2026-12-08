import invoicesJson from "../../data/invoices.json";
import paymentsJson from "../../data/payments.json";
import { db, schema } from "@/db/client";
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

export function loadContacts(): Contact[] {
  return db.select().from(schema.contacts).all();
}

/** Everything on the page is derived from source data + human decisions, on every request. */
export function loadQueue(asOf: string) {
  const resolutions = db.select().from(schema.paymentResolutions).all();
  const invoiceReviews = db
    .select()
    .from(schema.invoiceReviews)
    .all()
    .map((r) => ({ invoiceId: r.invoiceId, verdict: r.verdict }));
  const owners = new Map(db.select().from(schema.owners).all().map((o) => [o.tenantId, o.owner]));

  const rec = reconcile({ invoices, payments, resolutions, invoiceReviews, asOf });
  const queue = buildQueue({ rec, invoices, contacts: loadContacts(), owners });
  return { rec, queue };
}

import invoicesJson from "../../data/invoices.json";
import paymentsJson from "../../data/payments.json";
import { db, ensureSchema, schema } from "@/db/client";
import { latestBooking, reconcile } from "@/domain/reconcile";
import { buildQueue, type Contact } from "@/domain/queue";
import { defaultOwners } from "@/domain/advice";
import type { Invoice, Payment } from "@/domain/types";

export const invoices = invoicesJson as Invoice[];
export const payments = paymentsJson as Payment[];
export const TEAM = ["Sarah", "Jonas"] as const;
export type Member = (typeof TEAM)[number];
/**
 * Who is signed in. The demo opens as Sarah; `?as=Jonas` signs in as Jonas, so two tabs
 * show two people at once. Real accounts would set this from the session.
 */
export const DEFAULT_ME: Member = "Sarah";
export function resolveMe(param?: string | null): Member {
  return TEAM.find((m) => m.toLowerCase() === (param ?? "").toLowerCase()) ?? DEFAULT_ME;
}

/** "Today" in the app. The data stops at the last bank booking; ?asOf= lets you move through time. */
export function resolveAsOf(param?: string): string {
  return param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? param : latestBooking(payments);
}

export async function loadContacts(): Promise<(Contact & { createdAt: string })[]> {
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
  const rec = reconcile({ invoices, payments, resolutions, invoiceReviews, asOf });
  // Everyone has an owner from day one (split by street); taking or handing over a tenant overrides it.
  const owners = defaultOwners([...rec.tenants.values()], TEAM);
  for (const o of ownerRows) owners.set(o.tenantId, o.owner);
  const queue = buildQueue({ rec, invoices, contacts, owners });
  return { rec, queue, owners, resolutions, reviews, contacts };
}

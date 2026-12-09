import invoicesJson from "../../data/invoices.json";
import paymentsJson from "../../data/payments.json";
import { db, ensureSchema, schema } from "@/db/client";
import { latestBooking, reconcile } from "@/domain/reconcile";
import { buildQueue, type Contact } from "@/domain/queue";
import { buildLateList } from "@/domain/chase";
import { buildThreads, type Comment } from "@/domain/comments";
import { locks } from "@/server/presence";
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

export async function loadContacts(): Promise<Contact[]> {
  await ensureSchema();
  const rows = await db.select().from(schema.contacts);
  return rows.map((r) => ({ ...r, tone: r.tone ?? null, channel: r.channel ?? "rumli" }));
}

/**
 * Everything on a page is derived from the challenge data + the team's decisions, on every
 * request (CLAUDE.md: never cached or stored). Locks come from live presence.
 */
export async function loadState(asOf: string, me: string) {
  await ensureSchema();
  const [resolutions, reviews, rejections, snoozes, notes, contacts] = await Promise.all([
    db.select().from(schema.paymentResolutions),
    db.select().from(schema.invoiceReviews),
    db.select().from(schema.paymentRejections),
    db.select().from(schema.snoozes),
    db.select().from(schema.notes),
    loadContacts(),
  ]);
  const invoiceReviews = reviews.map((r) => ({ invoiceId: r.invoiceId, verdict: r.verdict }));
  const rec = reconcile({ invoices, payments, resolutions, invoiceReviews, rejections, asOf });
  const queue = buildQueue({ rec, invoices, contacts, owners: new Map() });
  const list = buildLateList({ rec, contacts, snoozes, locks: locks(), me });
  const comments = buildThreads(notes as Comment[]);
  return { rec, queue, list, contacts, resolutions, rejections, snoozes, comments };
}

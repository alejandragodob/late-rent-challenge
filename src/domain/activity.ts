import { addDays } from "./ledger";
import type { Contact } from "./queue";
import type { Reconciliation } from "./reconcile";
import type { MatchMethod, Payment } from "./types";

/** Something the team did, recorded with who and when. */
type Done = { by: string; at: string };

/**
 * Who did what: the team's own actions (messages, payments placed, invoices decided)
 * and what Rumli did by itself (payments matched from the bank, duplicates cancelled).
 */
export type ActivityEvent =
  | ({ kind: "message"; tenantId: string; note: string | null } & Done)
  | ({ kind: "placed"; payment: Payment; tenantId: string | null } & Done)
  | ({ kind: "invoice"; invoiceId: string; tenantId: string; verdict: "duplicate" | "valid" } & Done)
  | { kind: "matched"; payment: Payment; tenantId: string; method: MatchMethod; by: "Rumli" }
  | { kind: "cancelled"; invoiceId: string; tenantId: string; original: string; by: "Rumli" };

export type ActivityDay = { date: string; events: ActivityEvent[] };

export type ActivityInput = {
  rec: Reconciliation;
  payments: Payment[];
  contacts: (Contact & { createdAt?: string })[];
  resolutions: { paymentId: string; tenantId: string | null; by: string; createdAt: string }[];
  reviews: { invoiceId: string; verdict: "duplicate" | "valid"; by: string; createdAt: string }[];
  /** How far back Rumli's own work goes. */
  days?: number;
};

/**
 * The team's activity, newest first, by day. People's actions happen "today" (the app's
 * today is the last bank booking), newest first; Rumli's bank matches are dated by booking.
 */
export function buildActivity(input: ActivityInput): ActivityDay[] {
  const { rec, payments, contacts, resolutions, reviews, days = 7 } = input;
  const today = rec.asOf;
  const byPayment = new Map(payments.map((p) => [p.id, p]));
  const invoiceTenant = new Map(rec.duplicateChecks.map((c) => [c.invoice.id, c.invoice.tenant_id]));

  const people: (ActivityEvent & { date: string; at: string })[] = [
    ...contacts.map((c) => ({
      kind: "message" as const,
      date: c.on,
      at: c.createdAt ?? c.on,
      by: c.by,
      tenantId: c.tenantId,
      note: c.note ?? null,
    })),
    ...resolutions
      .filter((r) => byPayment.has(r.paymentId))
      .map((r) => ({
        kind: "placed" as const,
        date: today,
        at: r.createdAt,
        by: r.by,
        payment: byPayment.get(r.paymentId)!,
        tenantId: r.tenantId,
      })),
    ...reviews
      .filter((r) => invoiceTenant.has(r.invoiceId))
      .map((r) => ({
        kind: "invoice" as const,
        date: today,
        at: r.createdAt,
        by: r.by,
        invoiceId: r.invoiceId,
        tenantId: invoiceTenant.get(r.invoiceId)!,
        verdict: r.verdict,
      })),
  ].filter((e) => e.date <= today);

  const since = addDays(today, -days);
  const placedByPerson = new Set(resolutions.map((r) => r.paymentId));
  const rumli: (ActivityEvent & { date: string })[] = [
    ...rec.matches
      .filter((m) => m.method !== "manual" && !placedByPerson.has(m.paymentId))
      .map((m) => ({ m, p: byPayment.get(m.paymentId)! }))
      .filter(({ p }) => p && p.booked_at > since && p.booked_at <= today)
      .map(({ m, p }) => ({
        kind: "matched" as const,
        date: p.booked_at,
        payment: p,
        tenantId: m.tenantId,
        method: m.method,
        by: "Rumli" as const,
      })),
    ...rec.duplicateChecks
      .filter((c) => c.decidedBy === "rumli" && c.verdict === "duplicate")
      .filter((c) => c.invoice.issued_at > since && c.invoice.issued_at <= today)
      .map((c) => ({
        kind: "cancelled" as const,
        date: c.invoice.issued_at,
        invoiceId: c.invoice.id,
        tenantId: c.invoice.tenant_id,
        original: c.original.id,
        by: "Rumli" as const,
      })),
  ];

  const dates = [...new Set([...people, ...rumli].map((e) => e.date))].sort().reverse();
  return dates.map((date) => ({
    date,
    events: [
      // People first, newest first: that's what a colleague needs to see.
      ...people.filter((e) => e.date === date).sort((a, b) => b.at.localeCompare(a.at)),
      ...rumli.filter((e) => e.date === date),
    ].map(({ date: _d, ...e }) => e as ActivityEvent),
  }));
}

import type { TenantLedger } from "./ledger";
import type { Contact } from "./queue";
import type { Reconciliation } from "./reconcile";
import type { MatchMethod, Payment } from "./types";

export type TimelineEvent =
  | { kind: "invoice"; date: string; id: string; period: string; amount: number }
  | { kind: "payment"; date: string; id: string; amount: number; reference: string; method: MatchMethod }
  | { kind: "contact"; date: string; by: string; note: string | null };

export type TenantDetail = {
  ledger: TenantLedger;
  /** Newest first. */
  timeline: TimelineEvent[];
};

/** Everything Sarah needs on one screen before she writes to a tenant. */
export function tenantDetail(
  rec: Reconciliation,
  payments: Payment[],
  contacts: Contact[],
  tenantId: string,
): TenantDetail | null {
  const ledger = rec.ledgers.find((l) => l.tenant.id === tenantId);
  if (!ledger) return null;
  const paymentById = new Map(payments.map((p) => [p.id, p]));

  const timeline: TimelineEvent[] = [
    ...ledger.months.map((m) => ({
      kind: "invoice" as const,
      date: m.invoice.due_at,
      id: m.invoice.id,
      period: m.invoice.period,
      amount: m.invoice.amount,
    })),
    ...rec.matches
      .filter((m) => m.tenantId === tenantId)
      .map((m) => ({ m, p: paymentById.get(m.paymentId)! }))
      .filter(({ p }) => p && p.booked_at <= rec.asOf)
      .map(({ m, p }) => ({
        kind: "payment" as const,
        date: p.booked_at,
        id: p.id,
        amount: p.amount,
        reference: p.reference,
        method: m.method,
      })),
    ...contacts
      .filter((c) => c.tenantId === tenantId && c.on <= rec.asOf)
      .map((c) => ({ kind: "contact" as const, date: c.on, by: c.by, note: c.note ?? null })),
  ].sort((a, b) => b.date.localeCompare(a.date) || order(a) - order(b));

  return { ledger, timeline };
}

// Same day: show the contact first, then the payment, then the invoice.
const order = (e: TimelineEvent) => ({ contact: 0, payment: 1, invoice: 2 })[e.kind];

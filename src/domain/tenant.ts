import type { Reconciliation } from "./reconcile";
import type { Invoice, MatchMethod, Payment } from "./types";

export type StatementLine =
  | { kind: "invoice"; date: string; invoice: Invoice; balance: number }
  | { kind: "payment"; date: string; payment: Payment; method: MatchMethod; balance: number };

/**
 * A tenant's statement: every counted invoice (on its due date) and every payment placed on
 * them, oldest first, with the running balance. Duplicate invoices aren't counted (they're
 * not in the ledger's months), and payments after "today" aren't shown.
 */
export function statement(rec: Reconciliation, payments: Payment[], tenantId: string): StatementLine[] {
  const ledger = rec.ledgers.find((l) => l.tenant.id === tenantId);
  if (!ledger) return [];
  const byId = new Map(payments.map((p) => [p.id, p]));
  const lines = [
    ...ledger.months.map((m) => ({ kind: "invoice" as const, date: m.invoice.due_at, invoice: m.invoice })),
    ...rec.matches
      .filter((m) => m.tenantId === tenantId)
      .map((m) => ({ m, p: byId.get(m.paymentId) }))
      .filter((x): x is { m: (typeof rec.matches)[number]; p: Payment } => !!x.p && x.p.booked_at <= rec.asOf)
      .map(({ m, p }) => ({ kind: "payment" as const, date: p.booked_at, payment: p, method: m.method })),
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === "invoice" ? -1 : 1));
  let balance = 0;
  return lines.map((l) => {
    balance += l.kind === "invoice" ? l.invoice.amount : -l.payment.amount;
    return { ...l, balance };
  });
}

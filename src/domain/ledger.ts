import type { Invoice, Match, Payment, Tenant, Unmatched } from "./types";

export type OpenInvoice = { invoice: Invoice; remaining: number };

export type TenantStatus = "ok" | "late" | "needs_check";

export type TenantLedger = {
  tenant: Tenant;
  /** Amount due by asOf and not covered by matched payments. */
  overdue: number;
  open: OpenInvoice[];
  oldestDueAt: string | null;
  daysOverdue: number;
  /** Some money arrived for the oldest open invoice, but not all of it. */
  partlyPaid: boolean;
  status: TenantStatus;
  /** Unmatched payments that could be this tenant's. */
  possiblePayments: Unmatched[];
  /** Of the invoices due so far, how many were settled after their due date (or not at all). */
  history: { late: number; of: number };
  /** Every invoice due so far, oldest first, with the day it was fully paid (null = still open). */
  months: MonthRecord[];
};

export type MonthRecord = { invoice: Invoice; settledOn: string | null; onTime: boolean };

/** Replay payments in date order to see when each invoice was fully paid. */
function replay(due: Invoice[], paidOn: { date: string; amount: number }[]): MonthRecord[] {
  const sorted = [...paidOn].sort((a, b) => a.date.localeCompare(b.date));
  let cumulativePaid = 0;
  let i = 0;
  let cumulativeDue = 0;
  return due.map((invoice) => {
    cumulativeDue += invoice.amount;
    while (i < sorted.length && cumulativePaid < cumulativeDue) cumulativePaid += sorted[i++].amount;
    const settledOn = cumulativePaid >= cumulativeDue ? (sorted[i - 1]?.date ?? null) : null;
    return { invoice, settledOn, onTime: !!settledOn && settledOn <= invoice.due_at };
  });
}

/** Tenants pay up to about a month before the due date. */
export const PREPAY_WINDOW_DAYS = 35;

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/**
 * Per-tenant balance as of a date, computed from scratch every time, so it can't go stale.
 * Payments are applied to the oldest invoice first, whatever reference was typed:
 * money a tenant sends pays off their oldest debt.
 */
export function buildLedgers(opts: {
  tenants: Map<string, Tenant>;
  invoices: Invoice[];
  payments: Payment[];
  matches: Match[];
  unmatched: Unmatched[];
  excludedInvoices: Set<string>;
  asOf: string;
}): TenantLedger[] {
  const { tenants, invoices, payments, matches, unmatched, excludedInvoices, asOf } = opts;
  const paymentById = new Map(payments.map((p) => [p.id, p]));

  const paidBy = new Map<string, number>();
  const paidOn = new Map<string, { date: string; amount: number }[]>();
  for (const m of matches) {
    const p = paymentById.get(m.paymentId);
    if (!p || p.booked_at > asOf) continue;
    paidBy.set(m.tenantId, (paidBy.get(m.tenantId) ?? 0) + p.amount);
    paidOn.set(m.tenantId, [...(paidOn.get(m.tenantId) ?? []), { date: p.booked_at, amount: p.amount }]);
  }

  const dueBy = new Map<string, Invoice[]>();
  for (const inv of invoices) {
    if (excludedInvoices.has(inv.id) || inv.due_at > asOf) continue;
    dueBy.set(inv.tenant_id, [...(dueBy.get(inv.tenant_id) ?? []), inv]);
  }

  const ledgers: TenantLedger[] = [];
  for (const tenant of tenants.values()) {
    const due = (dueBy.get(tenant.id) ?? []).sort((a, b) => a.due_at.localeCompare(b.due_at));
    let credit = paidBy.get(tenant.id) ?? 0;
    const open: OpenInvoice[] = [];
    for (const invoice of due) {
      const applied = Math.min(credit, invoice.amount);
      credit -= applied;
      if (applied < invoice.amount) open.push({ invoice, remaining: invoice.amount - applied });
    }
    const overdue = open.reduce((s, o) => s + o.remaining, 0);
    const oldest = open[0];

    // An unplaced payment only matters for a tenant who owes money, and only if it arrived
    // around or after their debt started (tenants pay up to a month ahead).
    const windowStart = oldest ? addDays(oldest.invoice.due_at, -PREPAY_WINDOW_DAYS) : asOf;
    const possiblePayments =
      overdue > 0
        ? unmatched.filter(
            (u) =>
              u.candidates.includes(tenant.id) &&
              u.payment.booked_at >= windowStart &&
              u.payment.booked_at <= asOf,
          )
        : [];

    const months = replay(due, paidOn.get(tenant.id) ?? []);

    ledgers.push({
      tenant,
      overdue,
      open,
      oldestDueAt: oldest?.invoice.due_at ?? null,
      daysOverdue: oldest ? daysBetween(oldest.invoice.due_at, asOf) : 0,
      partlyPaid: !!oldest && oldest.remaining < oldest.invoice.amount,
      status: overdue === 0 ? "ok" : possiblePayments.length ? "needs_check" : "late",
      possiblePayments,
      history: { late: months.filter((m) => !m.onTime).length, of: months.length },
      months,
    });
  }
  return ledgers;
}

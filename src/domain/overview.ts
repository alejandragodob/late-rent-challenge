import { addDays, type TenantLedger } from "./ledger";
import type { Contact, Queue } from "./queue";
import type { Reconciliation } from "./reconcile";
import type { MatchMethod, Payment } from "./types";

/** How one rent month went, counted per unit (one invoice each). */
export type MonthCollection = {
  period: string;
  units: number;
  onTime: number;
  /** Paid, but after the due date. */
  late: number;
  /** Not fully paid yet. */
  unpaid: number;
  billed: number;
  outstanding: number;
};

export type Activity =
  | { kind: "payment"; date: string; payment: Payment; tenantId: string | null; tenant: string | null; method: MatchMethod | null }
  | { kind: "contact"; date: string; by: string; tenantId: string; tenant: string };

export type Overview = {
  asOf: string;
  /** The current rent month: the latest one already due. */
  thisMonth: MonthCollection;
  /** Everything owed right now, across all months. */
  outstanding: { amount: number; tenants: number };
  /** The last 12 rent months, oldest first. */
  months: MonthCollection[];
  /** What the team has to do, in tenants (payments for checks). */
  needs: { check: number; checkPayments: number; remind: number; follow: number; waiting: number; grace: number };
  /** Who owes the most. */
  topArrears: TenantLedger[];
  /** Money in and messages out over the last week, newest first. */
  activity: Activity[];
};

const ACTIVITY_DAYS = 7;

/** The rent dashboard: everything derived from the same reconciliation and queue as the rest of the page. */
export function buildOverview(opts: { rec: Reconciliation; queue: Queue; payments: Payment[]; contacts: Contact[] }): Overview {
  const { rec, queue, payments, contacts } = opts;
  const ledgers = rec.ledgers;

  const periods = [...new Set(ledgers.flatMap((l) => l.months.map((m) => m.invoice.period)))].sort();
  const months = periods.slice(-12).map((p) => collect(p, ledgers));
  const thisMonth = months.at(-1) ?? collect("", []);

  const owing = ledgers.filter((l) => l.overdue > 0);
  const tenantName = new Map([...rec.tenants].map(([id, t]) => [id, t.name]));
  const matchOf = new Map(rec.matches.map((m) => [m.paymentId, m]));
  const since = addDays(rec.asOf, -ACTIVITY_DAYS);

  const activity: Activity[] = [
    ...payments
      .filter((p) => p.booked_at > since && p.booked_at <= rec.asOf)
      .map((p) => {
        const m = matchOf.get(p.id);
        return {
          kind: "payment" as const,
          date: p.booked_at,
          payment: p,
          tenantId: m?.tenantId ?? null,
          tenant: m ? (tenantName.get(m.tenantId) ?? null) : null,
          method: m?.method ?? null,
        };
      }),
    ...contacts
      .filter((c) => c.on > since && c.on <= rec.asOf)
      .map((c) => ({ kind: "contact" as const, date: c.on, by: c.by, tenantId: c.tenantId, tenant: tenantName.get(c.tenantId) ?? c.tenantId })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return {
    asOf: rec.asOf,
    thisMonth,
    outstanding: { amount: owing.reduce((s, l) => s + l.overdue, 0), tenants: owing.length },
    months,
    needs: {
      check: queue.onHold.length,
      checkPayments: queue.checkPayments.length + queue.checkInvoices.length,
      remind: queue.firstReminder.length,
      follow: queue.followUp.length,
      waiting: queue.waiting.length,
      grace: queue.withinGrace.length,
    },
    topArrears: [...owing].sort((a, b) => b.overdue - a.overdue).slice(0, 5),
    activity,
  };
}

function collect(period: string, ledgers: TenantLedger[]): MonthCollection {
  const c: MonthCollection = { period, units: 0, onTime: 0, late: 0, unpaid: 0, billed: 0, outstanding: 0 };
  for (const l of ledgers) {
    for (const m of l.months) {
      if (m.invoice.period !== period) continue;
      c.units++;
      c.billed += m.invoice.amount;
      if (!m.settledOn) c.unpaid++;
      else if (m.onTime) c.onTime++;
      else c.late++;
    }
    for (const o of l.open) if (o.invoice.period === period) c.outstanding += o.remaining;
  }
  return c;
}

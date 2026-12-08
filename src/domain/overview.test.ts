import { describe, expect, it } from "vitest";
import invoicesJson from "../../data/invoices.json";
import paymentsJson from "../../data/payments.json";
import { reconcile } from "./reconcile";
import { buildQueue } from "./queue";
import { buildOverview } from "./overview";
import type { Invoice, Payment } from "./types";

const invoices = invoicesJson as Invoice[];
const payments = paymentsJson as Payment[];

describe("the rent overview, on Sarah's real data", () => {
  const rec = reconcile({ invoices, payments });
  const queue = buildQueue({ rec, invoices, contacts: [], owners: new Map() });
  const o = buildOverview({ rec, queue, payments, contacts: [] });

  it("reports on the current rent month, October 2026", () => {
    expect(o.thisMonth.period).toBe("2026-10");
    expect(o.months).toHaveLength(12);
    expect(o.months.at(-1)).toBe(o.thisMonth);
  });

  it("every unit is counted once: on time, late or unpaid", () => {
    for (const m of o.months) expect(m.onTime + m.late + m.unpaid).toBe(m.units);
  });

  it("what's outstanding adds up to the tenants' balances", () => {
    const total = rec.ledgers.reduce((s, l) => s + l.overdue, 0);
    expect(o.outstanding.amount).toBe(total);
    expect(o.months.reduce((s, m) => s + m.outstanding, 0)).toBeLessThanOrEqual(total);
  });

  it("the to-do counts are the queue's", () => {
    expect(o.needs).toMatchObject({
      check: queue.onHold.length,
      remind: queue.firstReminder.length,
      follow: queue.followUp.length,
      waiting: queue.waiting.length,
    });
  });

  it("lists who owes most first (Noah, 6 months), then Piotr (4 months)", () => {
    expect(o.topArrears.map((l) => l.tenant.name).slice(0, 2)).toEqual(["Noah Nowak", "Piotr Sørensen"]);
    const owed = o.topArrears.map((l) => l.overdue);
    expect([...owed].sort((a, b) => b - a)).toEqual(owed);
  });

  it("shows the last week's bank activity, newest first, nothing after today", () => {
    expect(o.activity.length).toBeGreaterThan(0);
    expect(o.activity.every((a) => a.date <= rec.asOf)).toBe(true);
    expect([...o.activity].sort((a, b) => b.date.localeCompare(a.date))).toEqual(o.activity);
  });
});

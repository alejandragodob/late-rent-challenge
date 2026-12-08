import { describe, expect, it } from "vitest";
import invoicesJson from "../../data/invoices.json";
import paymentsJson from "../../data/payments.json";
import { reconcile } from "./reconcile";
import { buildActivity } from "./activity";
import type { Invoice, Payment } from "./types";

const invoices = invoicesJson as Invoice[];
const payments = paymentsJson as Payment[];
const rec = reconcile({ invoices, payments });
const today = rec.asOf;

describe("buildActivity: who did what", () => {
  it("with nobody's actions yet, shows what Rumli matched from the bank this week", () => {
    const days = buildActivity({ rec, payments, contacts: [], resolutions: [], reviews: [] });
    expect(days.length).toBeGreaterThan(0);
    expect(days.every((d) => d.date <= today)).toBe(true);
    expect(days.flatMap((d) => d.events).every((e) => e.by === "Rumli")).toBe(true);
    expect(days.map((d) => d.date)).toEqual([...days.map((d) => d.date)].sort().reverse());
  });

  it("puts the team's actions first on today, newest first, with who did them", () => {
    const unplaced = queuePaymentId();
    const days = buildActivity({
      rec,
      payments,
      contacts: [
        { tenantId: "T072", by: "Sarah", on: today, note: "Hi Piotr", createdAt: "2026-12-08T09:00:00Z" },
        { tenantId: "T012", by: "Jonas", on: today, note: "Hi Karen", createdAt: "2026-12-08T09:05:00Z" },
      ],
      resolutions: [{ paymentId: unplaced, tenantId: "T011", by: "Jonas", createdAt: "2026-12-08T09:10:00Z" }],
      reviews: [],
    });
    const first = days[0];
    expect(first.date).toBe(today);
    expect(first.events.slice(0, 3).map((e) => [e.kind, e.by])).toEqual([
      ["placed", "Jonas"],
      ["message", "Jonas"],
      ["message", "Sarah"],
    ]);
  });

  it("doesn't also credit Rumli for a payment a person placed", () => {
    const unplaced = queuePaymentId();
    const resolutions = [{ paymentId: unplaced, tenantId: "T011", by: "Sarah", createdAt: "2026-12-08T09:00:00Z" }];
    const after = reconcile({ invoices, payments, resolutions });
    const events = buildActivity({ rec: after, payments, contacts: [], resolutions, reviews: [] }).flatMap((d) => d.events);
    expect(events.filter((e) => (e.kind === "matched" || e.kind === "placed") && e.payment.id === unplaced)).toHaveLength(1);
  });
});

/** An unplaced payment from the real data. */
function queuePaymentId(): string {
  return rec.unmatched.find((u) => u.candidates.includes("T011"))!.payment.id;
}

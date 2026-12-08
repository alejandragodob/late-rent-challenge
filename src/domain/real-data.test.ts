import { describe, expect, it } from "vitest";
import invoicesJson from "../../data/invoices.json";
import paymentsJson from "../../data/payments.json";
import { reconcile } from "./reconcile";
import { buildQueue } from "./queue";
import type { Invoice, Payment } from "./types";

const invoices = invoicesJson as Invoice[];
const payments = paymentsJson as Payment[];

describe("on Sarah's real data", () => {
  const rec = reconcile({ invoices, payments });

  it("uses the last bank booking as today", () => {
    expect(rec.asOf).toBe("2026-10-13");
  });

  it("every payment is matched, ignored, or listed as unmatched: nothing silently dropped", () => {
    expect(rec.matches.length + rec.unmatched.length + rec.ignored.length).toBe(payments.length);
  });

  it("agrees with the bank's own invoice reference whenever there is one", () => {
    const byPayment = new Map(rec.matches.map((m) => [m.paymentId, m.tenantId]));
    const tenantOf = new Map(invoices.map((i) => [i.id, i.tenant_id]));
    for (const p of payments.filter((p) => p.invoice_id)) {
      expect(byPayment.get(p.id)).toBe(tenantOf.get(p.invoice_id!));
    }
  });

  it("decides by itself that Lars Kowalski's second March invoice is a duplicate, and doesn't chase him for it", () => {
    expect(rec.suspectedDuplicates.get("INV-0618")).toBe("INV-0617");
    expect(rec.duplicateChecks).toEqual([
      expect.objectContaining({ verdict: "duplicate", decidedBy: "rumli", invoice: expect.objectContaining({ id: "INV-0618" }) }),
    ]);
    const lars = rec.ledgers.find((l) => l.tenant.id === "T052")!;
    expect(lars.open.map((o) => o.invoice.id)).not.toContain("INV-0618");
  });

  it("never puts a tenant who could have paid into a reminder list", () => {
    const q = buildQueue({ rec, invoices, contacts: [], owners: new Map() });
    const chased = [...q.firstReminder, ...q.followUp].map((r) => r.ledger.tenant.id);
    const onHold = new Set(q.onHold.map((l) => l.tenant.id));
    expect(chased.some((id) => onHold.has(id))).toBe(false);
  });
});

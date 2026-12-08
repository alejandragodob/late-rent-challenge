import { describe, expect, it } from "vitest";
import { classifyDuplicates } from "./duplicates";
import { reconcile } from "./reconcile";
import { buildQueue } from "./queue";
import type { Invoice, Payment } from "./types";

const lars = (id: string, period: string, amount = 13900, issued_at = "2026-02-19"): Invoice => ({
  id,
  tenant_id: "T052",
  tenant: "Lars Kowalski",
  address: "Vestergade 104, 2. tv",
  period,
  amount,
  issued_at,
  due_at: `${period}-01`,
});
const pay = (id: string, booked_at: string, amount: number, reference: string): Payment => ({
  id,
  booked_at,
  amount,
  reference,
  invoice_id: null,
});

// A normal year around the incident: one rent invoice a month.
const usual = [lars("INV-0500", "2026-01", 13900, "2025-12-19"), lars("INV-0560", "2026-02", 13900, "2026-01-19")];

describe("classifyDuplicates: the platform decides, a person only when it's unclear", () => {
  it("a copy issued the same day, for the usual rent, while the first was paid: duplicate", () => {
    const [c] = classifyDuplicates(
      [...usual, lars("INV-0617", "2026-03"), lars("INV-0618", "2026-03")],
      [pay("P1", "2026-02-26", 13900, "INV-0617")],
    );
    expect(c).toMatchObject({ verdict: "duplicate", decidedBy: "rumli" });
    expect(c.invoice.id).toBe("INV-0618");
    expect(c.reasons).toEqual(["same_amount", "same_issue_date", "matches_rent", "original_paid"]);
  });

  it("a second invoice for another amount is a separate charge: real", () => {
    const [c] = classifyDuplicates([...usual, lars("INV-0617", "2026-03"), lars("INV-0618", "2026-03", 2400)], []);
    expect(c).toMatchObject({ verdict: "real", reasons: ["different_amount"] });
  });

  it("a second invoice the tenant paid by its own number: real", () => {
    const [c] = classifyDuplicates(
      [...usual, lars("INV-0617", "2026-03"), lars("INV-0618", "2026-03")],
      [pay("P1", "2026-02-26", 13900, "INV-0617"), pay("P2", "2026-03-02", 13900, "INV-0618")],
    );
    expect(c).toMatchObject({ verdict: "real", reasons: ["paid_separately"] });
  });

  it("same amount but issued on another day could be a correction: a person checks", () => {
    const [c] = classifyDuplicates([...usual, lars("INV-0617", "2026-03"), lars("INV-0618", "2026-03", 13900, "2026-03-05")], []);
    expect(c.verdict).toBe("unsure");
    expect(c.reasons).toContain("issued_apart");
  });

  it("a person's decision wins over the evidence", () => {
    const [c] = classifyDuplicates(
      [...usual, lars("INV-0617", "2026-03"), lars("INV-0618", "2026-03")],
      [pay("P1", "2026-02-26", 13900, "INV-0617")],
      [{ invoiceId: "INV-0618", verdict: "valid" }],
    );
    expect(c).toMatchObject({ verdict: "real", decidedBy: "person" });
  });
});

describe("what that means for the queue", () => {
  const invoices = [...usual, lars("INV-0617", "2026-03"), lars("INV-0618", "2026-03")];
  const payments = [
    pay("P0", "2026-01-01", 13900, "INV-0500"),
    pay("P00", "2026-02-01", 13900, "INV-0560"),
    pay("P1", "2026-02-26", 13900, "INV-0617"),
  ];

  it("a clear duplicate is never debt and never lands in Check first", () => {
    const rec = reconcile({ invoices, payments, asOf: "2026-03-20" });
    const q = buildQueue({ rec, invoices, contacts: [], owners: new Map() });
    expect(rec.ledgers[0]?.status).toBe("ok");
    expect(q.checkInvoices).toEqual([]);
    expect(q.settledInvoices.map((c) => c.invoice.id)).toEqual(["INV-0618"]);
  });

  it("an unclear one isn't debt either, until someone confirms it (D8)", () => {
    const unclear = [...usual, lars("INV-0617", "2026-03"), lars("INV-0618", "2026-03", 13900, "2026-03-05")];
    const rec = reconcile({ invoices: unclear, payments, asOf: "2026-03-20" });
    const q = buildQueue({ rec, invoices: unclear, contacts: [], owners: new Map() });
    expect(rec.ledgers[0]?.status).toBe("ok");
    expect(q.checkInvoices.map((c) => c.invoice.id)).toEqual(["INV-0618"]);
  });
});

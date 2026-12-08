import { describe, expect, it } from "vitest";
import { matchPayments, findSuspectedDuplicates, nameTokens } from "./matching";
import { reconcile } from "./reconcile";
import { buildQueue, contactConflict, type Contact } from "./queue";
import type { Invoice, Payment } from "./types";

let n = 0;
function inv(tenant_id: string, tenant: string, period: string, amount: number, id?: string): Invoice {
  return {
    id: id ?? `INV-${5000 + ++n}`,
    tenant_id,
    tenant,
    address: "Somewhere 1",
    period,
    amount,
    issued_at: `${period}-01`,
    due_at: `${period}-01`,
  };
}
function pay(id: string, booked_at: string, amount: number, reference: string): Payment {
  return { id, booked_at, amount, reference, invoice_id: null };
}

const ida = (p: string, id?: string) => inv("T1", "Ida Johansen", p, 8900, id);
const karen = (p: string) => inv("T2", "Karen Nowak", p, 10200);
const karenJ = (p: string) => inv("T3", "Karen Jørgensen", p, 13900);
const emil = (p: string) => inv("T4", "Emil Lund", p, 10200);

describe("nameTokens", () => {
  it("drops words that say nothing about the sender", () => {
    expect(nameTokens("husleje Schmidt")).toEqual(["schmidt"]);
    expect(nameTokens("2026-02 rent")).toEqual([]);
    expect(nameTokens("")).toEqual([]);
  });
});

describe("matchPayments", () => {
  const invoices = [ida("2026-09", "INV-0001"), karen("2026-09"), karenJ("2026-09"), emil("2026-09")];

  it("matches an invoice id in the reference", () => {
    const r = matchPayments(invoices, [pay("P1", "2026-09-01", 8900, "INV-0001")]);
    expect(r.matches).toEqual([{ paymentId: "P1", tenantId: "T1", method: "invoice_ref" }]);
  });

  it("finds an invoice id inside longer text", () => {
    const r = matchPayments(invoices, [pay("P1", "2026-09-01", 8900, "rent inv-0001 thanks")]);
    expect(r.matches[0]?.tenantId).toBe("T1");
  });

  it("matches a name that fits exactly one tenant", () => {
    const r = matchPayments(invoices, [pay("P1", "2026-09-01", 8900, "Ida")]);
    expect(r.matches).toEqual([{ paymentId: "P1", tenantId: "T1", method: "name" }]);
  });

  it("uses the amount to split tenants who share a first name", () => {
    const r = matchPayments(invoices, [pay("P1", "2026-09-01", 13900, "Karen")]);
    expect(r.matches[0]?.tenantId).toBe("T3");
  });

  it("refuses to guess when only the amount is known", () => {
    const r = matchPayments(invoices, [pay("P1", "2026-09-01", 10200, "rent")]);
    expect(r.matches).toEqual([]);
    expect(r.unmatched[0]).toMatchObject({ reason: "no_identity", candidates: ["T2", "T4"] });
  });

  it("treats an empty reference like an unknown sender", () => {
    const r = matchPayments(invoices, [pay("P1", "2026-09-01", 8900, "")]);
    expect(r.unmatched[0]).toMatchObject({ reason: "no_identity", candidates: ["T1"] });
  });

  it("accepts half the rent as a plausible amount (tenants paying in two halves)", () => {
    const r = matchPayments(invoices, [pay("P1", "2026-09-01", 5100, "rent")]);
    expect(r.unmatched[0]?.candidates).toEqual(["T2", "T4"]);
  });

  it("applies a person's decision over anything else", () => {
    const r = matchPayments(invoices, [pay("P1", "2026-09-01", 10200, "rent"), pay("P2", "2026-09-02", 1, "?")], [
      { paymentId: "P1", tenantId: "T4" },
      { paymentId: "P2", tenantId: null },
    ]);
    expect(r.matches).toEqual([{ paymentId: "P1", tenantId: "T4", method: "manual" }]);
    expect(r.ignored).toEqual(["P2"]);
  });
});

describe("findSuspectedDuplicates", () => {
  it("flags a second invoice for the same tenant and month, keeping the one that was paid", () => {
    const a = ida("2026-03", "INV-0617");
    const b = ida("2026-03", "INV-0618");
    const dups = findSuspectedDuplicates([a, b], [pay("P1", "2026-03-01", 8900, "INV-0618")]);
    expect([...dups]).toEqual([["INV-0617", "INV-0618"]]);
  });
});

describe("reconcile", () => {
  it("a tenant who paid is not late (the incident in Sarah's message)", () => {
    const r = reconcile({
      invoices: [ida("2026-09")],
      payments: [pay("P1", "2026-09-03", 8900, "Ida Johansen")],
      asOf: "2026-09-20",
    });
    expect(r.ledgers[0]).toMatchObject({ status: "ok", overdue: 0 });
  });

  it("puts a tenant on hold when an unplaced payment could be theirs", () => {
    const r = reconcile({
      invoices: [karen("2026-09"), emil("2026-09")],
      payments: [pay("P1", "2026-09-03", 10200, "rent")],
      asOf: "2026-09-20",
    });
    expect(r.ledgers.map((l) => l.status)).toEqual(["needs_check", "needs_check"]);
  });

  it("resolves an ambiguous name when only one candidate was missing money", () => {
    const invoices = [inv("T5", "Piotr Sørensen", "2026-09", 11000), inv("T6", "Magnus Sørensen", "2026-09", 11000, "INV-0900")];
    const r = reconcile({
      invoices,
      payments: [pay("P1", "2026-09-01", 11000, "INV-0900"), pay("P2", "2026-09-02", 11000, "husleje sørensen")],
      asOf: "2026-09-20",
    });
    expect(r.matches).toContainEqual({ paymentId: "P2", tenantId: "T5", method: "name_balance" });
    expect(r.ledgers.every((l) => l.status === "ok")).toBe(true);
  });

  it("keeps an ambiguous name open when both candidates owe money", () => {
    const invoices = [inv("T7", "Louise Hansen", "2026-09", 7900), inv("T8", "Laura Hansen", "2026-09", 7900)];
    const r = reconcile({ invoices, payments: [pay("P1", "2026-09-02", 7900, "husleje hansen")], asOf: "2026-09-20" });
    expect(r.unmatched[0]?.candidates.sort()).toEqual(["T7", "T8"]);
  });

  it("shows what is left after a half payment", () => {
    const r = reconcile({
      invoices: [inv("T9", "Mette Frandsen", "2026-09", 7900)],
      payments: [pay("P1", "2026-08-31", 3950, "Mette Frandsen")],
      asOf: "2026-09-20",
    });
    expect(r.ledgers[0]).toMatchObject({ status: "late", overdue: 3950, partlyPaid: true });
  });

  it("pays the oldest invoice first, whatever month the reference names", () => {
    const r = reconcile({
      invoices: [ida("2026-08"), ida("2026-09")],
      payments: [pay("P1", "2026-09-02", 8900, "Ida 2026-09")],
      asOf: "2026-09-20",
    });
    expect(r.ledgers[0]?.open.map((o) => o.invoice.period)).toEqual(["2026-09"]);
  });

  it("does not count a suspected duplicate invoice as debt", () => {
    const r = reconcile({
      invoices: [ida("2026-03", "INV-0617"), ida("2026-03", "INV-0618")],
      payments: [pay("P1", "2026-03-01", 8900, "INV-0617")],
      asOf: "2026-03-20",
    });
    expect(r.ledgers[0]?.status).toBe("ok");
  });

  it("counts it again once a person marks it as a real invoice", () => {
    const r = reconcile({
      invoices: [ida("2026-03", "INV-0617"), ida("2026-03", "INV-0618")],
      payments: [pay("P1", "2026-03-01", 8900, "INV-0617")],
      invoiceReviews: [{ invoiceId: "INV-0618", verdict: "valid" }],
      asOf: "2026-03-20",
    });
    expect(r.ledgers[0]).toMatchObject({ status: "late", overdue: 8900 });
  });

  it("ignores invoices not yet due and payments after the as-of date", () => {
    const r = reconcile({
      invoices: [ida("2026-10")],
      payments: [pay("P1", "2026-10-20", 8900, "Ida")],
      asOf: "2026-09-25",
    });
    expect(r.ledgers[0]?.overdue).toBe(0);
  });
});

describe("buildQueue", () => {
  const invoices = [ida("2026-09"), emil("2026-09")];
  const rec = reconcile({ invoices, payments: [], asOf: "2026-09-20" });

  it("puts uncontacted late tenants in first reminder, oldest first", () => {
    const q = buildQueue({ rec, invoices, contacts: [], owners: new Map() });
    expect(q.firstReminder.map((r) => r.ledger.tenant.id).sort()).toEqual(["T1", "T4"]);
  });

  it("moves a contacted tenant to waiting, then to follow up after a week", () => {
    const contacts: Contact[] = [{ tenantId: "T1", by: "Jonas", on: "2026-09-15" }];
    const q = buildQueue({ rec, invoices, contacts, owners: new Map() });
    expect(q.waiting.map((r) => r.ledger.tenant.id)).toEqual(["T1"]);
    expect(q.waiting[0]?.nextOn).toBe("2026-09-22");

    const later = reconcile({ invoices, payments: [], asOf: "2026-09-25" });
    const q2 = buildQueue({ rec: later, invoices, contacts, owners: new Map() });
    expect(q2.followUp.map((r) => r.ledger.tenant.id)).toEqual(["T1"]);
  });

  it("does not chase inside the grace period", () => {
    const early = reconcile({ invoices, payments: [], asOf: "2026-09-04" });
    const q = buildQueue({ rec: early, invoices, contacts: [], owners: new Map() });
    expect(q.firstReminder).toEqual([]);
    expect(q.withinGrace).toHaveLength(2);
  });

  it("drops a tenant from every list the moment their payment arrives", () => {
    const paid = reconcile({ invoices, payments: [pay("P1", "2026-09-19", 8900, "Ida")], asOf: "2026-09-20" });
    const q = buildQueue({ rec: paid, invoices, contacts: [], owners: new Map() });
    expect(q.firstReminder.map((r) => r.ledger.tenant.id)).toEqual(["T4"]);
  });

  it("ranks suggestions for an unplaced payment by evidence", () => {
    const invs = [karen("2026-08"), karen("2026-09"), emil("2026-09")];
    const r = reconcile({
      invoices: invs,
      payments: [pay("P1", "2026-08-02", 10200, "Karen Nowak"), pay("P2", "2026-09-03", 10200, "2026-09 rent")],
      asOf: "2026-09-20",
    });
    const q = buildQueue({ rec: r, invoices: invs, contacts: [], owners: new Map() });
    expect(q.checkPayments[0]?.suggestions.map((s) => s.tenant.id)).toEqual(["T2", "T4"]);
    expect(q.onHold).toHaveLength(2);
  });
});

describe("contactConflict", () => {
  const contacts: Contact[] = [{ tenantId: "T1", by: "Sarah", on: "2026-09-10" }];
  it("blocks a second contact two days later (the incident in Sarah's message)", () => {
    expect(contactConflict("T1", "2026-09-12", contacts)?.by).toBe("Sarah");
  });
  it("allows a follow up after the waiting period", () => {
    expect(contactConflict("T1", "2026-09-17", contacts)).toBeNull();
  });
});

import { tenantDetail } from "./tenant";

describe("tenantDetail", () => {
  it("shows each month as on time, late or open, and a newest-first timeline", () => {
    const invoices = [ida("2026-07"), ida("2026-08"), ida("2026-09")];
    const payments = [pay("P1", "2026-06-28", 8900, "Ida"), pay("P2", "2026-08-10", 8900, "Ida")];
    const rec = reconcile({ invoices, payments, asOf: "2026-09-20" });
    const contacts: Contact[] = [{ tenantId: "T1", by: "Sarah", on: "2026-09-15", note: "asked for a date" }];
    const d = tenantDetail(rec, payments, contacts, "T1")!;

    expect(d.ledger.months.map((m) => [m.invoice.period, m.onTime, m.settledOn])).toEqual([
      ["2026-07", true, "2026-06-28"],
      ["2026-08", false, "2026-08-10"],
      ["2026-09", false, null],
    ]);
    expect(d.timeline.map((e) => e.kind)).toEqual(["contact", "invoice", "payment", "invoice", "invoice", "payment"]);
  });

  it("returns null for an unknown tenant", () => {
    expect(tenantDetail(reconcile({ invoices: [ida("2026-09")], payments: [] }), [], [], "nope")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import invoicesJson from "../../data/invoices.json";
import paymentsJson from "../../data/payments.json";
import { reconcile } from "./reconcile";
import { buildQueue } from "./queue";
import { defaultOwners, holdAdvice, shouldEscalate } from "./advice";
import type { Invoice, Payment, Tenant } from "./types";

const invoices = invoicesJson as Invoice[];
const payments = paymentsJson as Payment[];
const rec = reconcile({ invoices, payments });
const queue = buildQueue({ rec, invoices, contacts: [], owners: new Map() });
const ledger = (name: string) => rec.ledgers.find((l) => l.tenant.name === name)!;

describe("holdAdvice: Rumli's read of whose payment it is", () => {
  it("Louise: 'husleje hansen' points at her alone, so Rumli says it's most likely hers", () => {
    const a = holdAdvice(ledger("Louise Hansen"), queue.checkPayments);
    expect(a.likely?.payment.reference).toBe("husleje hansen");
    expect(a.likely?.rivals).toEqual([]);
    expect(a.reads[0]).toBe(a.likely);
  });

  it("Noah: every payment fits Alma just as well, so Rumli can't tell and says who else to ask", () => {
    const a = holdAdvice(ledger("Noah Nowak"), queue.checkPayments);
    expect(a.likely).toBeNull();
    expect(a.reads.every((r) => r.verdict === "tied")).toBe(true);
    expect(a.rivals.map((t) => t.name)).toEqual(["Alma Andersen"]);
  });

  it("Clara: the payment fits someone else better, so Rumli says who", () => {
    const a = holdAdvice(ledger("Clara Nielsen"), queue.checkPayments);
    expect(a.likely).toBeNull();
    expect(a.reads.every((r) => r.verdict === "unlikely")).toBe(true);
    expect(a.betterFit.length).toBeGreaterThan(0);
  });

  it("never calls a payment likely when someone else fits better", () => {
    for (const l of queue.onHold) {
      for (const r of holdAdvice(l, queue.checkPayments).reads) {
        if (r.verdict === "likely") expect(r.rivals).toEqual([]);
      }
    }
  });
});

describe("shouldEscalate", () => {
  it("suggests escalating from 3 unpaid months (Piotr, 4), not before (Line, 1)", () => {
    expect(shouldEscalate(ledger("Piotr Sørensen"))).toBe(true);
    expect(shouldEscalate(ledger("Line Bach"))).toBe(false);
  });
});

describe("defaultOwners: the team splits tenants by street", () => {
  const tenants = [...rec.tenants.values()] as Tenant[];
  const owners = defaultOwners(tenants, ["Sarah", "Jonas"]);
  const street = (t: Tenant) => t.address.replace(/\s+\d.*$/, "");

  it("gives every tenant an owner", () => {
    expect(owners.size).toBe(tenants.length);
  });

  it("keeps a street with one person", () => {
    const byStreet = new Map<string, Set<string>>();
    for (const t of tenants) byStreet.set(street(t), (byStreet.get(street(t)) ?? new Set()).add(owners.get(t.id)!));
    for (const people of byStreet.values()) expect(people.size).toBe(1);
  });

  it("splits the load evenly, give or take one street", () => {
    const sarah = [...owners.values()].filter((o) => o === "Sarah").length;
    const biggestStreet = Math.max(...tenants.map((t) => tenants.filter((u) => street(u) === street(t)).length));
    expect(Math.abs(sarah - (tenants.length - sarah))).toBeLessThanOrEqual(biggestStreet);
  });
});

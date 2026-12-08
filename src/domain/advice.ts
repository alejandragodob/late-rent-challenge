import type { TenantLedger } from "./ledger";
import type { PaymentCheck } from "./queue";
import type { Payment, Tenant } from "./types";

/**
 * Rumli's own read of a situation, so a person doesn't have to work it out.
 * Suggestions only: a person still confirms.
 */

/** How strongly one unplaced payment points at this tenant, compared with the others who could have sent it. */
export type PaymentRead = {
  payment: Payment;
  /** "likely": this tenant fits best, alone. "tied": others fit just as well. "unlikely": someone fits better. */
  verdict: "likely" | "tied" | "unlikely";
  why: string[];
  /** The other tenants who fit as well or better. */
  rivals: Tenant[];
  /** How many tenants who owe money could have sent it at all. */
  fits: number;
};

export type HoldAdvice = {
  /** Most telling first. */
  reads: PaymentRead[];
  /** The payment that's most likely theirs, if one stands out. */
  likely: PaymentRead | null;
  /** Everyone else who fits these payments just as well: who to ask if the bank data can't tell. */
  rivals: Tenant[];
  /** When every payment fits someone else better: who. The payment is probably theirs, not this tenant's. */
  betterFit: Tenant[];
};

export function holdAdvice(ledger: TenantLedger, checks: PaymentCheck[]): HoldAdvice {
  const byPayment = new Map(checks.map((c) => [c.payment.id, c]));
  const order = { likely: 0, tied: 1, unlikely: 2 };
  const reads = ledger.possiblePayments
    .map(({ payment }): PaymentRead => {
      const suggestions = byPayment.get(payment.id)?.suggestions ?? [];
      const mine = suggestions.find((s) => s.tenant.id === ledger.tenant.id);
      const score = mine?.score ?? 0;
      const others = suggestions.filter((s) => s.tenant.id !== ledger.tenant.id);
      const better = others.filter((s) => s.score > score);
      const equal = others.filter((s) => s.score === score);
      const verdict = better.length ? "unlikely" : equal.length ? "tied" : score > 0 ? "likely" : "tied";
      return { payment, verdict, why: mine?.why ?? [], rivals: [...better, ...equal].map((s) => s.tenant), fits: suggestions.length };
    })
    .sort(
      (a, b) =>
        order[a.verdict] - order[b.verdict] ||
        a.rivals.length - b.rivals.length ||
        a.fits - b.fits ||
        a.payment.booked_at.localeCompare(b.payment.booked_at),
    );
  const rivals = new Map<string, Tenant>();
  for (const r of reads) if (r.verdict === "tied") for (const t of r.rivals) rivals.set(t.id, t);
  const betterFit = new Map<string, Tenant>();
  if (reads.every((r) => r.verdict === "unlikely")) for (const r of reads) for (const t of r.rivals) betterFit.set(t.id, t);
  return {
    reads,
    likely: reads.find((r) => r.verdict === "likely") ?? null,
    rivals: [...rivals.values()],
    betterFit: [...betterFit.values()],
  };
}

/** From this many unpaid months, another friendly reminder isn't enough: suggest escalating. */
export const ESCALATE_AFTER_MONTHS = 3;

export const shouldEscalate = (ledger: TenantLedger) => ledger.open.length >= ESCALATE_AFTER_MONTHS;

/**
 * Who looks after which tenant, before anyone has decided: tenants are split between
 * the team by street, so one person knows a building and its people, and the load is even.
 * A person's own choice (taking a tenant, handing one over) always wins over this.
 */
export function defaultOwners(tenants: Tenant[], team: readonly string[]): Map<string, string> {
  const street = (t: Tenant) => t.address.replace(/\s+\d.*$/, "");
  const streets = new Map<string, Tenant[]>();
  for (const t of tenants) streets.set(street(t), [...(streets.get(street(t)) ?? []), t]);
  const load = new Map(team.map((p) => [p, 0]));
  const owners = new Map<string, string>();
  const sorted = [...streets].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  for (const [, people] of sorted) {
    const person = [...load].sort((a, b) => a[1] - b[1])[0][0];
    for (const t of people) owners.set(t.id, person);
    load.set(person, load.get(person)! + people.length);
  }
  return owners;
}

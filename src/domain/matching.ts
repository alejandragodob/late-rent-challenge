import type {
  Invoice,
  Match,
  Payment,
  PaymentResolution,
  Tenant,
  Unmatched,
} from "./types";

const INVOICE_REF = /INV-\d+/i;

/** Words tenants type that say nothing about who they are. */
const NOISE = new Set(["husleje", "leje", "rent", "for", "til", "the", "betaling", "payment", "month", "maaned", "måned"]);

export function nameTokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-zæøåäöüé]+/)
    .filter((t) => t.length > 1 && !NOISE.has(t));
}

/** One tenant per tenant_id, with the rent from their latest invoice. */
export function tenantsFrom(invoices: Invoice[]): Map<string, Tenant> {
  const tenants = new Map<string, Tenant>();
  const byDue = [...invoices].sort((a, b) => a.due_at.localeCompare(b.due_at));
  for (const inv of byDue) {
    tenants.set(inv.tenant_id, { id: inv.tenant_id, name: inv.tenant, address: inv.address, rent: inv.amount });
  }
  return tenants;
}

/** A plausible amount for a tenant: the full rent, or half of it (some tenants pay in two halves). */
function fitsRent(amount: number, rent: number): boolean {
  return amount === rent || amount * 2 === rent;
}

export type MatchResult = {
  matches: Match[];
  unmatched: Unmatched[];
  /** Payments a human said are not rent. */
  ignored: string[];
};

/**
 * Tie each bank payment to a tenant, or say honestly that we can't.
 *
 * Tiers, strongest first:
 * 1. A human already decided (manual).
 * 2. The reference contains a known invoice id.
 * 3. The reference names exactly one tenant (and the amount is not absurd for them).
 * Anything else stays unmatched with a list of candidates. We never guess from the amount alone:
 * guessing is how a tenant who paid ends up being chased.
 */
export function matchPayments(
  invoices: Invoice[],
  payments: Payment[],
  resolutions: PaymentResolution[] = [],
): MatchResult {
  const tenants = tenantsFrom(invoices);
  const invoiceById = new Map(invoices.map((i) => [i.id, i]));
  const resolved = new Map(resolutions.map((r) => [r.paymentId, r.tenantId]));
  const tenantTokens = [...tenants.values()].map((t) => ({ tenant: t, tokens: new Set(nameTokens(t.name)) }));

  const result: MatchResult = { matches: [], unmatched: [], ignored: [] };

  for (const p of payments) {
    if (resolved.has(p.id)) {
      const tenantId = resolved.get(p.id)!;
      if (tenantId === null) result.ignored.push(p.id);
      else result.matches.push({ paymentId: p.id, tenantId, method: "manual" });
      continue;
    }

    const ref = p.reference ?? "";
    const invoiceId = ref.match(INVOICE_REF)?.[0].toUpperCase();
    const invoice = invoiceId ? invoiceById.get(invoiceId) : undefined;
    if (invoice) {
      result.matches.push({ paymentId: p.id, tenantId: invoice.tenant_id, method: "invoice_ref" });
      continue;
    }

    const words = nameTokens(ref);
    if (words.length > 0) {
      const named = tenantTokens
        .filter(({ tokens }) => words.every((w) => tokens.has(w)))
        .map(({ tenant }) => tenant);

      if (named.length === 1 && p.amount <= named[0].rent) {
        result.matches.push({ paymentId: p.id, tenantId: named[0].id, method: "name" });
        continue;
      }
      if (named.length > 1) {
        const byAmount = named.filter((t) => fitsRent(p.amount, t.rent));
        if (byAmount.length === 1) {
          result.matches.push({ paymentId: p.id, tenantId: byAmount[0].id, method: "name" });
          continue;
        }
        result.unmatched.push({
          payment: p,
          reason: "ambiguous_name",
          candidates: (byAmount.length ? byAmount : named).map((t) => t.id),
        });
        continue;
      }
    }

    const byAmount = [...tenants.values()].filter((t) => fitsRent(p.amount, t.rent)).map((t) => t.id);
    result.unmatched.push({
      payment: p,
      reason: byAmount.length ? "no_identity" : "no_candidate",
      candidates: byAmount,
    });
  }

  return result;
}

/**
 * Two invoices for the same tenant and month look like a billing error.
 * We keep the one a payment points to (or the first one) and flag the rest,
 * so a billing mistake never turns into a reminder.
 */
export function findSuspectedDuplicates(invoices: Invoice[], payments: Payment[]): Map<string, string> {
  const referenced = new Set(
    payments.map((p) => p.reference?.match(INVOICE_REF)?.[0].toUpperCase()).filter(Boolean) as string[],
  );
  const groups = new Map<string, Invoice[]>();
  for (const inv of invoices) {
    const key = `${inv.tenant_id}|${inv.period}`;
    groups.set(key, [...(groups.get(key) ?? []), inv]);
  }
  const suspects = new Map<string, string>(); // suspect id -> kept id
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const kept = group.find((i) => referenced.has(i.id)) ?? [...group].sort((a, b) => a.id.localeCompare(b.id))[0];
    for (const inv of group) if (inv.id !== kept.id) suspects.set(inv.id, kept.id);
  }
  return suspects;
}

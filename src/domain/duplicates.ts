import { findSuspectedDuplicates } from "./matching";
import type { Invoice, InvoiceReview, Payment } from "./types";

const INVOICE_REF = /INV-\d+/i;

/** What the evidence says about a second invoice for the same tenant and month. */
export type DuplicateVerdict = "duplicate" | "real" | "unsure";

/**
 * Each piece of evidence, as a code the UI turns into a sentence.
 * - different_amount: it's for another amount than the first one, so it's a separate charge
 * - paid_separately: the tenant paid this invoice by its own number
 * - same_amount / same_issue_date: identical to the first one
 * - issued_apart: same amount, but issued on another day (could be a corrected or extra invoice)
 * - matches_rent: the amount is the tenant's usual monthly rent
 * - original_paid: the first invoice was paid, by its invoice number
 */
export type DuplicateReason =
  | "different_amount"
  | "paid_separately"
  | "same_amount"
  | "same_issue_date"
  | "issued_apart"
  | "matches_rent"
  | "original_paid";

export type DuplicateCheck = {
  /** The extra invoice. */
  invoice: Invoice;
  /** The invoice it looks like a copy of: the one a payment points to, or the first one. */
  original: Invoice;
  verdict: DuplicateVerdict;
  reasons: DuplicateReason[];
  /** "rumli" when the evidence settled it, "person" when someone on the team decided. */
  decidedBy: "rumli" | "person";
};

/**
 * Decide, from the evidence, whether a second invoice for the same tenant and month is
 * a billing duplicate or a real charge. Only the unclear ones go to a person.
 *
 * - Different amount, or paid by its own invoice number: a real invoice.
 * - Same amount, issued the same day, and it's the tenant's usual rent: a duplicate.
 * - Anything else (e.g. same amount, issued on a different day): unsure, a person checks.
 *
 * A person's decision always wins.
 */
export function classifyDuplicates(invoices: Invoice[], payments: Payment[], reviews: InvoiceReview[] = []): DuplicateCheck[] {
  const byId = new Map(invoices.map((i) => [i.id, i]));
  const paidByRef = new Set(
    payments
      .map((p) => p.invoice_id ?? p.reference?.match(INVOICE_REF)?.[0].toUpperCase())
      .filter(Boolean) as string[],
  );
  const reviewed = new Map(reviews.map((r) => [r.invoiceId, r.verdict]));

  return [...findSuspectedDuplicates(invoices, payments)].map(([id, originalId]) => {
    const invoice = byId.get(id)!;
    const original = byId.get(originalId)!;
    const auto = judge(invoice, original, invoices, paidByRef);
    const human = reviewed.get(id);
    return human
      ? { invoice, original, verdict: human === "valid" ? "real" : "duplicate", reasons: auto.reasons, decidedBy: "person" }
      : { invoice, original, ...auto, decidedBy: "rumli" };
  });
}

function judge(
  invoice: Invoice,
  original: Invoice,
  invoices: Invoice[],
  paidByRef: Set<string>,
): { verdict: DuplicateVerdict; reasons: DuplicateReason[] } {
  if (invoice.amount !== original.amount) return { verdict: "real", reasons: ["different_amount"] };
  if (paidByRef.has(invoice.id)) return { verdict: "real", reasons: ["paid_separately"] };

  const reasons: DuplicateReason[] = ["same_amount"];
  const sameDay = invoice.issued_at === original.issued_at;
  reasons.push(sameDay ? "same_issue_date" : "issued_apart");
  const isRent = invoice.amount === usualRent(invoice.tenant_id, invoices);
  if (isRent) reasons.push("matches_rent");
  if (paidByRef.has(original.id)) reasons.push("original_paid");

  return { verdict: sameDay && isRent ? "duplicate" : "unsure", reasons };
}

/** The amount this tenant is invoiced most months. */
function usualRent(tenantId: string, invoices: Invoice[]): number | null {
  const counts = new Map<number, number>();
  for (const i of invoices) if (i.tenant_id === tenantId) counts.set(i.amount, (counts.get(i.amount) ?? 0) + 1);
  let best: number | null = null;
  for (const [amount, n] of counts) if (best === null || n > counts.get(best)!) best = amount;
  return best;
}

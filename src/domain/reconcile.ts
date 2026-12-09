import { addDays, buildLedgers, PREPAY_WINDOW_DAYS, type TenantLedger } from "./ledger";
import { matchPayments, tenantsFrom } from "./matching";
import { classifyDuplicates, type DuplicateCheck } from "./duplicates";
import type { Invoice, InvoiceReview, Match, Payment, PaymentResolution, Tenant, Unmatched } from "./types";

export type Reconciliation = {
  asOf: string;
  tenants: Map<string, Tenant>;
  matches: Match[];
  unmatched: Unmatched[];
  ignored: string[];
  /** Second invoices for the same tenant and month, each with a verdict and the evidence for it. */
  duplicateChecks: DuplicateCheck[];
  /** Invoice id -> the invoice it duplicates, for every one not counted as debt (a duplicate, or not yet clear). */
  suspectedDuplicates: Map<string, string>;
  ledgers: TenantLedger[];
};

/** The latest bank booking: the freshest moment we actually know about. */
export function latestBooking(payments: Payment[]): string {
  return payments.reduce((max, p) => (p.booked_at > max ? p.booked_at : max), "0000-00-00");
}

/**
 * Would this tenant still have unpaid invoices around the time of this payment, without it?
 * If not, they had no reason to send it, so they're not the sender.
 */
function neededMoneyAround(
  tenantId: string,
  payment: Payment,
  invoices: Invoice[],
  payments: Map<string, Payment>,
  matches: Match[],
  excluded: Set<string>,
): boolean {
  const horizon = addDays(payment.booked_at, PREPAY_WINDOW_DAYS);
  const due = invoices
    .filter((i) => i.tenant_id === tenantId && !excluded.has(i.id) && i.due_at <= horizon)
    .reduce((s, i) => s + i.amount, 0);
  const paid = matches
    .filter((m) => m.tenantId === tenantId)
    .reduce((s, m) => s + (payments.get(m.paymentId)?.amount ?? 0), 0);
  return paid < due;
}

export function reconcile(input: {
  invoices: Invoice[];
  payments: Payment[];
  resolutions?: PaymentResolution[];
  invoiceReviews?: InvoiceReview[];
  /** "Not theirs": tenants a person ruled out for a payment. They stop being suggested for it. */
  rejections?: { paymentId: string; tenantId: string }[];
  asOf?: string;
}): Reconciliation {
  const { invoices, payments, resolutions = [], invoiceReviews = [], rejections = [] } = input;
  const asOf = input.asOf ?? latestBooking(payments);
  const tenants = tenantsFrom(invoices);
  const paymentById = new Map(payments.map((p) => [p.id, p]));

  // A real invoice is debt. A duplicate never is, and an unclear one isn't until someone confirms it (D8).
  const duplicateChecks = classifyDuplicates(invoices, payments, invoiceReviews);
  const suspectedDuplicates = new Map(
    duplicateChecks.filter((c) => c.verdict !== "real").map((c) => [c.invoice.id, c.original.id]),
  );
  const excluded = new Set(suspectedDuplicates.keys());

  const { matches, unmatched: found, ignored } = matchPayments(invoices, payments, resolutions);
  const ruledOut = new Set(rejections.map((r) => `${r.paymentId}:${r.tenantId}`));
  const unmatched = found.map((u) => ({ ...u, candidates: u.candidates.filter((t) => !ruledOut.has(`${u.payment.id}:${t}`)) }));

  // Second pass, only for names that fit several tenants: drop candidates who were fully paid
  // without this payment. Repeat, since each new match can settle another payment.
  let remaining = unmatched;
  for (let changed = true; changed; ) {
    changed = false;
    const next: Unmatched[] = [];
    for (const u of remaining) {
      if (u.reason !== "ambiguous_name") {
        next.push(u);
        continue;
      }
      const needy = u.candidates.filter((t) =>
        neededMoneyAround(t, u.payment, invoices, paymentById, matches, excluded),
      );
      if (needy.length === 1) {
        matches.push({ paymentId: u.payment.id, tenantId: needy[0], method: "name_balance" });
        changed = true;
      } else {
        next.push(needy.length > 1 ? { ...u, candidates: needy } : u);
      }
    }
    remaining = next;
  }

  const ledgers = buildLedgers({
    tenants,
    invoices,
    payments,
    matches,
    unmatched: remaining,
    excludedInvoices: excluded,
    asOf,
  });

  return { asOf, tenants, matches, unmatched: remaining, ignored, duplicateChecks, suspectedDuplicates, ledgers };
}

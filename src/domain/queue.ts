import { addDays, daysBetween, type TenantLedger } from "./ledger";
import type { Reconciliation } from "./reconcile";
import type { DuplicateCheck } from "./duplicates";
import type { Invoice, Match, Payment, Tenant, Unmatched } from "./types";

export type Tone = "friendly" | "firm" | "final";

/** One entry in the chasing log. */
export type Contact = {
  tenantId: string;
  by: string;
  on: string;
  note?: string | null;
  tone?: Tone | null;
  subject?: string | null;
  /** "rumli": sent from Rumli and logged automatically. "manual": sent elsewhere, logged by hand. */
  channel?: "rumli" | "manual";
  id?: number;
  createdAt?: string;
};

export type Rules = {
  /** Days after the due date before we chase. Bank transfers can take a couple of days. */
  graceDays: number;
  /** Days to wait after a contact before the next one. Also the window that blocks double contact. */
  followUpAfterDays: number;
};

export const DEFAULT_RULES: Rules = { graceDays: 5, followUpAfterDays: 7 };

/** Why a tenant might have sent a payment. */
export type Signal = "exact_amount" | "month" | "free_text";
export type Suggestion = {
  tenant: Tenant;
  overdue: number;
  score: number;
  why: string[];
  signals: Signal[];
  /** Their open invoices and how late the oldest is: what tells two candidates apart. */
  openInvoices: number;
  daysOverdue: number;
};

export type PaymentCheck = { payment: Payment; reason: Unmatched["reason"]; suggestions: Suggestion[] };

export type ChaseRow = {
  ledger: TenantLedger;
  owner: string | null;
  /** Contacts since this tenant's oldest unpaid invoice fell due, newest first. */
  contacts: Contact[];
  nextOn: string | null;
};

export type Queue = {
  asOf: string;
  checkPayments: PaymentCheck[];
  /** Second invoices the evidence can't settle: a person decides. */
  checkInvoices: DuplicateCheck[];
  /** Second invoices already settled (by the evidence or by a person), shown so anyone can see why. */
  settledInvoices: DuplicateCheck[];
  firstReminder: ChaseRow[];
  followUp: ChaseRow[];
  waiting: ChaseRow[];
  /** Late, but on hold until a payment above is checked. */
  onHold: TenantLedger[];
  /** Late, but inside the grace period. */
  withinGrace: TenantLedger[];
};

/**
 * Rank who most likely sent an unplaced payment. Suggestions only: a person confirms.
 * Signals: they owe exactly this amount, the reference's month matches one they owe,
 * and they have sent free-text references before.
 */
export function suggest(u: Unmatched, rec: Reconciliation): Suggestion[] {
  const ledgerOf = new Map(rec.ledgers.map((l) => [l.tenant.id, l]));
  const freeTextSenders = new Set(
    rec.matches.filter((m: Match) => m.method !== "invoice_ref").map((m) => m.tenantId),
  );
  const period = u.payment.reference.match(/\d{4}-\d{2}/)?.[0];

  return u.candidates
    .map((id) => ledgerOf.get(id)!)
    .filter((l) => l && l.overdue > 0)
    .map((l) => {
      const why: string[] = [];
      const signals: Signal[] = [];
      let score = 0;
      if (l.open.some((o) => o.remaining === u.payment.amount)) {
        score += 2;
        why.push("owes exactly this amount");
        signals.push("exact_amount");
      }
      if (period && l.open.some((o) => o.invoice.period === period)) {
        score += 2;
        why.push(`owes ${period}`);
        signals.push("month");
      }
      if (freeTextSenders.has(l.tenant.id)) {
        score += 1;
        why.push("has paid without invoice number before");
        signals.push("free_text");
      }
      return { tenant: l.tenant, overdue: l.overdue, score, why, signals, openInvoices: l.open.length, daysOverdue: l.daysOverdue };
    })
    .sort((a, b) => b.score - a.score || b.overdue - a.overdue);
}

/**
 * How to present a payment check: one clear match, or several tenants Rumli can't tell
 * apart. For a tie, the signals they all share are said once, and each candidate keeps
 * only what's different about them, so the card doesn't repeat the same reason per row.
 */
export function readCheck(c: PaymentCheck): {
  kind: "one" | "tie";
  candidates: Suggestion[];
  shared: Signal[];
  others: Suggestion[];
} {
  const best = c.suggestions.filter((s) => s.score === c.suggestions[0]?.score);
  const others = c.suggestions.filter((s) => !best.includes(s));
  const shared = best.length > 1 ? best[0].signals.filter((g) => best.every((s) => s.signals.includes(g))) : [];
  return { kind: best.length > 1 ? "tie" : "one", candidates: best, shared, others };
}

export function buildQueue(opts: {
  rec: Reconciliation;
  invoices: Invoice[];
  contacts: Contact[];
  owners: Map<string, string>;
  rules?: Rules;
}): Queue {
  const { rec, invoices, contacts, owners, rules = DEFAULT_RULES } = opts;

  // Only payments that could explain somebody's debt are worth a person's time now.
  const relevant = new Map<string, Unmatched>();
  for (const l of rec.ledgers) for (const u of l.possiblePayments) relevant.set(u.payment.id, u);
  const checkPayments = [...relevant.values()]
    .map((u) => ({ payment: u.payment, reason: u.reason, suggestions: suggest(u, rec) }))
    .sort((a, b) => b.payment.booked_at.localeCompare(a.payment.booked_at));

  const checkInvoices = rec.duplicateChecks.filter((c) => c.verdict === "unsure");
  const settledInvoices = rec.duplicateChecks.filter((c) => c.verdict !== "unsure");

  const queue: Queue = {
    asOf: rec.asOf,
    checkPayments,
    checkInvoices,
    settledInvoices,
    firstReminder: [],
    followUp: [],
    waiting: [],
    onHold: [],
    withinGrace: [],
  };

  for (const ledger of rec.ledgers) {
    if (ledger.status === "ok") continue;
    if (ledger.status === "needs_check") {
      queue.onHold.push(ledger);
      continue;
    }
    if (ledger.daysOverdue <= rules.graceDays) {
      queue.withinGrace.push(ledger);
      continue;
    }
    const episode = contacts
      .filter((c) => c.tenantId === ledger.tenant.id && c.on >= ledger.oldestDueAt! && c.on <= rec.asOf)
      .sort((a, b) => b.on.localeCompare(a.on));
    const row: ChaseRow = {
      ledger,
      owner: owners.get(ledger.tenant.id) ?? null,
      contacts: episode,
      nextOn: episode[0] ? addDays(episode[0].on, rules.followUpAfterDays) : null,
    };
    if (!episode.length) queue.firstReminder.push(row);
    else if (daysBetween(episode[0].on, rec.asOf) >= rules.followUpAfterDays) queue.followUp.push(row);
    else queue.waiting.push(row);
  }

  const urgent = (a: ChaseRow, b: ChaseRow) =>
    b.ledger.daysOverdue - a.ledger.daysOverdue || b.ledger.overdue - a.ledger.overdue;
  queue.firstReminder.sort(urgent);
  queue.followUp.sort(urgent);
  queue.waiting.sort((a, b) => (a.nextOn ?? "").localeCompare(b.nextOn ?? ""));
  queue.onHold.sort((a, b) => b.daysOverdue - a.daysOverdue);
  return queue;
}

/**
 * The guard against the "two emails two days apart" incident: refuse a contact if
 * anyone contacted this tenant within the follow-up window, unless explicitly overridden.
 */
export function contactConflict(
  tenantId: string,
  on: string,
  contacts: Contact[],
  rules: Rules = DEFAULT_RULES,
): Contact | null {
  const recent = contacts
    .filter((c) => c.tenantId === tenantId && c.on <= on && daysBetween(c.on, on) < rules.followUpAfterDays)
    .sort((a, b) => b.on.localeCompare(a.on));
  return recent[0] ?? null;
}

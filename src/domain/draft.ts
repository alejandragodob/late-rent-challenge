import { addDays, daysBetween, type TenantLedger } from "./ledger";
import type { Tone } from "./queue";

/**
 * Reminder drafts. Everything in a draft comes from the invoice, bank and chasing data:
 * no fees, no legal steps, nothing invented. A person reads and edits it before Send.
 */

/** Firm and final notices ask to pay within this many days. Configuration, not a guess per email. */
export const PAY_BY_DAYS = 7;
/** Over this many days late, the draft is a final notice and offers a payment plan. */
export const FINAL_AFTER_DAYS = 30;

/** The facts a draft is written from. Plain data, so the drafting panel can redraft in the browser. */
export type DraftFacts = {
  name: string;
  first: string;
  overdue: number;
  daysOverdue: number;
  open: { id: string; period: string; remaining: number; amount: number }[];
  /** Emails since the oldest unpaid invoice fell due. */
  reminders: number;
  lastContactOn: string | null;
  history: { late: number; of: number };
  /** Days late, for each month that was paid late. */
  lateDays: number[];
  asOf: string;
};

export function draftFacts(ledger: TenantLedger, reminders: number, lastContactOn: string | null, asOf: string): DraftFacts {
  return {
    name: ledger.tenant.name,
    first: ledger.tenant.name.split(" ")[0],
    overdue: ledger.overdue,
    daysOverdue: ledger.daysOverdue,
    open: ledger.open.map((o) => ({ id: o.invoice.id, period: o.invoice.period, remaining: o.remaining, amount: o.invoice.amount })),
    reminders,
    lastContactOn,
    history: ledger.history,
    lateDays: ledger.months.filter((m) => m.settledOn && !m.onTime).map((m) => daysBetween(m.invoice.due_at, m.settledOn!)),
    asOf,
  };
}

/**
 * Friendly: no reminder yet and a good record. Firm: one reminder already sent, or late
 * most months. Final notice: two or more reminders, or more than 30 days late.
 */
export function suggestTone(f: DraftFacts): Tone {
  if (f.reminders >= 2 || f.daysOverdue > FINAL_AFTER_DAYS) return "final";
  if (f.reminders === 1 || (f.history.of > 0 && f.history.late * 2 > f.history.of)) return "firm";
  return "friendly";
}

export const planByDefault = (f: DraftFacts) => f.daysOverdue > FINAL_AFTER_DAYS;

export const TONE_LABEL: Record<Tone, string> = { friendly: "Friendly", firm: "Firm", final: "Final notice" };

/** "Why this draft": the facts behind the suggestion, in plain words. */
export function whyDraft(f: DraftFacts): string[] {
  const tone = suggestTone(f);
  const lines: string[] = [];
  lines.push(
    `${f.daysOverdue} days late, ${fmtAmount(f.overdue)} owed. ` +
      (f.reminders === 0
        ? "No reminder yet."
        : `${f.reminders} ${f.reminders === 1 ? "reminder" : "reminders"} so far, the last on ${fmtDay(f.lastContactOn!)}.`),
  );
  if (f.lateDays.length === 0) {
    lines.push("Has always paid on time until now.");
  } else {
    const max = Math.max(...f.lateDays);
    lines.push(
      `Paid late ${f.lateDays.length} of ${f.history.of} months` +
        (max <= 14 ? `, within two weeks each time.` : `; when late, after about ${Math.round(avg(f.lateDays))} days.`),
    );
  }
  lines.push(
    tone === "final"
      ? `Final notice: ${f.reminders >= 2 ? "two reminders haven't worked" : `more than ${FINAL_AFTER_DAYS} days late`}.`
      : tone === "firm"
        ? `Firm: ${f.reminders === 1 ? "one reminder already sent and still unpaid" : "paid late in most months"}.`
        : "Friendly: first reminder, and a good record.",
  );
  if (planByDefault(f)) lines.push("Offers a payment plan: a large amount, more than a month late.");
  return lines;
}

export function draftReminder(f: DraftFacts, opts: { tone: Tone; plan: boolean; user: string }): { subject: string; body: string } {
  const { tone, plan, user } = opts;
  const months = listWords(f.open.map((o) => monthName(o.period)));
  const payBy = fmtDay(addDays(f.asOf, PAY_BY_DAYS), true);
  const invoices = f.open.map((o) => `- ${o.id} (${monthName(o.period)}): ${fmtAmount(o.remaining)}${o.remaining < o.amount ? ` still open of ${fmtAmount(o.amount)}` : ""}`).join("\n");
  const reference = f.open.length === 1
    ? `Please use ${f.open[0].id} as the payment reference, so it reaches your account straight away.`
    : `Please use the invoice number as the payment reference (one transfer per invoice, or all numbers in one reference), so it reaches your account straight away.`;
  const paid = "Already paid? Just reply with the date and amount, and we'll find it on our side.";

  const opening = {
    friendly: `This is a friendly reminder that we haven't received your rent for ${months} yet.`,
    firm: `We still haven't received your rent for ${months}, and it is now ${f.daysOverdue} days overdue.`,
    final: `Your rent for ${months} is now ${f.daysOverdue} days overdue${f.reminders ? `, and our earlier ${f.reminders === 1 ? "reminder has" : "reminders have"} not been answered with a payment` : ""}.`,
  }[tone];
  const ask = {
    friendly: `The amount due is ${fmtAmount(f.overdue)}:`,
    firm: `Please pay ${fmtAmount(f.overdue)} by ${payBy}:`,
    final: `This is a formal reminder on behalf of the owner. Please pay ${fmtAmount(f.overdue)} by ${payBy}:`,
  }[tone];
  const planText = "If paying it all at once is difficult, reply to this email and we'll agree a payment plan with you.";

  const body = [
    `Hi ${f.first},`,
    opening,
    `${ask}\n${invoices}`,
    reference,
    plan ? planText : null,
    paid,
    `Kind regards,\n${user}, Rumli Property Management`,
  ].filter(Boolean).join("\n\n");

  const subject = {
    friendly: `Reminder: rent for ${months}`,
    firm: `Your rent for ${months} is overdue`,
    final: `Final notice: rent for ${months}`,
  }[tone];
  return { subject, body };
}

const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const monthName = (period: string) => new Date(`${period}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
const fmtDay = (d: string, year = false) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
/** "13.900 DKK", as on the rest of the page. */
export const fmtAmount = (n: number) => `${n.toLocaleString("da-DK")} DKK`;
function listWords(xs: string[]) {
  return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
}

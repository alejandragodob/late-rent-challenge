import type { LateRow } from "./chase";
import { draftFacts, suggestTone } from "./draft";
import type { PaymentCheck } from "./queue";

/** One thing on the Overview's "Needs your attention" list, with the one action that settles it. */
export type AttentionItem = {
  kind: "payments" | "final" | "reminder" | "followup";
  title: string;
  detail: string;
  action: string;
  tenantId: string | null;
  /** What's at stake: amount owed × days late, so a big old debt outranks a small new one. */
  impact: number;
};

/**
 * "Sorted by what's most likely to cost money." Each late tenant who needs an email now,
 * plus one line for the unplaced payments. Those rank as high as the biggest debt they
 * might cover, because chasing someone who already paid is the costliest mistake.
 * Locked, snoozed and recently emailed tenants are left out: someone is on it.
 */
export function needsAttention(opts: { rows: LateRow[]; checkPayments: PaymentCheck[]; asOf: string; limit?: number }): AttentionItem[] {
  const { rows, checkPayments, asOf, limit = 5 } = opts;
  const impact = (r: LateRow) => r.ledger.overdue * Math.max(1, r.ledger.daysOverdue);
  const items: AttentionItem[] = [];

  const held = rows.filter((r) => r.possiblePayment);
  if (checkPayments.length && held.length) {
    const top = [...held].sort((a, b) => impact(b) - impact(a));
    items.push({
      kind: "payments",
      title: `${checkPayments.length} bank ${checkPayments.length === 1 ? "payment" : "payments"} might belong to late tenants`,
      detail: `Check before anyone emails ${listNames(top.map((r) => r.ledger.tenant.name.split(" ")[0]))}.`,
      action: "Check payments",
      tenantId: null,
      impact: impact(top[0]),
    });
  }

  for (const r of rows) {
    if (r.possiblePayment || r.inGrace || r.state === "locked" || r.state === "snoozed") continue;
    if (r.last && r.followUpOn && r.followUpOn > asOf) continue; // emailed this week: give it time
    const f = draftFacts(r.ledger, r.contacts.length, r.last?.on ?? null, asOf);
    const name = r.ledger.tenant.name;
    const owed = `${r.ledger.overdue.toLocaleString("da-DK")} DKK`;
    if (suggestTone(f) === "final") {
      items.push({
        kind: "final",
        title: `${name} is ${r.ledger.daysOverdue} days late`,
        detail: `${owed} owed · ${r.contacts.length ? `${r.contacts.length} ${r.contacts.length === 1 ? "reminder" : "reminders"}, no payment` : "no reminder yet"}`,
        action: "Draft final notice",
        tenantId: r.ledger.tenant.id,
        impact: impact(r),
      });
    } else if (!r.last) {
      items.push({
        kind: "reminder",
        title: `${name} hasn't had a reminder`,
        detail: `${owed} · ${r.ledger.daysOverdue} days late`,
        action: "Draft reminder",
        tenantId: r.ledger.tenant.id,
        impact: impact(r),
      });
    } else {
      items.push({
        kind: "followup",
        title: `${name} still hasn't paid`,
        detail: `${owed} · last emailed ${day(r.last.on)} by ${r.last.by}`,
        action: "Draft follow-up",
        tenantId: r.ledger.tenant.id,
        impact: impact(r),
      });
    }
  }
  return items.sort((a, b) => b.impact - a.impact).slice(0, limit);
}

function listNames(names: string[]) {
  const shown = names.slice(0, 3);
  const more = names.length - shown.length;
  return more > 0 ? `${shown.join(", ")} and ${more} more` : shown.length > 1 ? `${shown.slice(0, -1).join(", ")} or ${shown.at(-1)}` : shown[0];
}

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

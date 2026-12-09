import { DEFAULT_RULES, type Contact, type Rules } from "./queue";
import { addDays, daysBetween, type TenantLedger } from "./ledger";
import type { Reconciliation } from "./reconcile";

/** "Remind us on 20 Oct instead": a tenant parked until a date. */
export type Snooze = { tenantId: string; until: string; label: string; by: string; createdAt?: string };

/** Someone has a draft open for this tenant right now. Live state, never stored. */
export type Lock = { by: string; since: number };

/**
 * Where a late tenant stands in the chasing, from the log. Exactly one of these.
 * - not_contacted: nobody has emailed since the oldest unpaid invoice fell due
 * - locked: a colleague has a draft open for them right now
 * - contacted: emailed (by anyone, from Rumli or logged by hand)
 * - snoozed: parked until a date ("Follow up on 20 Oct")
 */
export type ChaseState = "not_contacted" | "locked" | "contacted" | "snoozed";

export type LateRow = {
  ledger: TenantLedger;
  state: ChaseState;
  /** Emails since the oldest unpaid invoice fell due, newest first. */
  contacts: Contact[];
  last: Contact | null;
  /** When a follow-up is due: a week after the last email. */
  followUpOn: string | null;
  lock: Lock | null;
  snooze: Snooze | null;
  /** An unplaced bank payment could be theirs: check it before anyone emails. */
  possiblePayment: boolean;
  /** Still inside the grace period: transfers can take a few days. */
  inGrace: boolean;
};

export type LateList = {
  rows: LateRow[];
  summary: { late: number; outstanding: number; notContacted: number };
  /** Who "Draft reminders for N tenants" goes through, in list order. */
  batch: LateRow[];
};

/**
 * The late-rent list. Everyone who owes money, with their chasing state read from the
 * log, sorted so the next thing to do is on top: not contacted first (payments to check
 * after the clean ones), then contacted, then snoozed; within each, the longest late first.
 */
export function buildLateList(opts: {
  rec: Reconciliation;
  contacts: Contact[];
  snoozes?: Snooze[];
  /** Tenant id -> who is drafting. The signed-in person's own lock doesn't block them. */
  locks?: Map<string, Lock>;
  me: string;
  rules?: Rules;
}): LateList {
  const { rec, contacts, snoozes = [], locks = new Map(), me, rules = DEFAULT_RULES } = opts;
  const snoozeOf = new Map(snoozes.filter((s) => s.until > rec.asOf).map((s) => [s.tenantId, s]));

  const rows: LateRow[] = rec.ledgers
    .filter((l) => l.overdue > 0)
    .map((ledger) => {
      const id = ledger.tenant.id;
      const episode = contacts
        .filter((c) => c.tenantId === id && c.on >= ledger.oldestDueAt! && c.on <= rec.asOf)
        .sort((a, b) => b.on.localeCompare(a.on) || (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
      const last = episode[0] ?? null;
      const lock = locks.get(id);
      const othersLock = lock && lock.by !== me ? lock : null;
      const snooze = snoozeOf.get(id) ?? null;
      const state: ChaseState = othersLock ? "locked" : snooze ? "snoozed" : last ? "contacted" : "not_contacted";
      return {
        ledger,
        state,
        contacts: episode,
        last,
        followUpOn: last ? addDays(last.on, rules.followUpAfterDays) : null,
        lock: othersLock,
        snooze,
        possiblePayment: ledger.status === "needs_check",
        inGrace: ledger.daysOverdue <= rules.graceDays,
      };
    });

  const rank = (r: LateRow) => {
    const fresh = r.state === "not_contacted" || (r.state === "locked" && !r.last);
    if (fresh) return r.possiblePayment ? 1 : 0;
    return r.state === "snoozed" ? 3 : 2;
  };
  rows.sort((a, b) => rank(a) - rank(b) || b.ledger.daysOverdue - a.ledger.daysOverdue || b.ledger.overdue - a.ledger.overdue);

  return {
    rows,
    summary: {
      late: rows.length,
      outstanding: rows.reduce((s, r) => s + r.ledger.overdue, 0),
      notContacted: rows.filter((r) => !r.last && r.state !== "snoozed").length,
    },
    batch: rows.filter((r) => r.state === "not_contacted" && !r.possiblePayment && !r.inGrace),
  };
}

/** Someone emailed this tenant less than this many days ago: warn before another email. */
export const RECENT_CONTACT_DAYS = 5;

/** The most recent email to a tenant within the warning window, if any (D6). */
export function recentContact(tenantId: string, contacts: Contact[], asOf: string): (Contact & { daysAgo: number }) | null {
  const recent = contacts
    .filter((c) => c.tenantId === tenantId && c.on <= asOf && daysBetween(c.on, asOf) < RECENT_CONTACT_DAYS)
    .sort((a, b) => b.on.localeCompare(a.on) || (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))[0];
  return recent ? { ...recent, daysAgo: daysBetween(recent.on, asOf) } : null;
}

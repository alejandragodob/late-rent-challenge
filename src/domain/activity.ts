import { addDays } from "./ledger";
import type { Snooze } from "./chase";
import type { Thread } from "./comments";
import type { Contact } from "./queue";
import type { Reconciliation } from "./reconcile";
import type { Payment } from "./types";

/**
 * The Overview's team feed: what people did (emails, payments placed or ruled out,
 * snoozes) and what the bank sync did by itself, newest first. Built from the stored
 * decisions on every request; nothing new is stored. Live items (who is writing now)
 * come from presence, in the browser.
 */
export type FeedItem =
  | { kind: "email"; at: string; by: string; tenantId: string; tone: Contact["tone"]; channel: "rumli" | "manual" }
  | { kind: "placed"; at: string; by: string; tenantId: string | null; payment: Payment }
  | { kind: "ruled_out"; at: string; by: string; tenantId: string; payment: Payment }
  | { kind: "snoozed"; at: string; by: string; tenantId: string; label: string }
  | { kind: "comment"; at: string; by: string; tenantId: string; text: string; reply: boolean }
  | { kind: "bank"; at: string; matched: number; toCheck: number };

export function buildFeed(opts: {
  rec: Reconciliation;
  payments: Payment[];
  contacts: Contact[];
  resolutions: { paymentId: string; tenantId: string | null; by: string; createdAt: string }[];
  rejections: { paymentId: string; tenantId: string; by: string; createdAt: string }[];
  snoozes: Snooze[];
  comments?: Thread[];
  days?: number;
  limit?: number;
}): FeedItem[] {
  const { rec, payments, contacts, resolutions, rejections, snoozes, comments = [], days = 7, limit = 8 } = opts;
  const byId = new Map(payments.map((p) => [p.id, p]));
  // People's actions carry a real timestamp; the bank sync is dated by its booking day.
  const people: FeedItem[] = [
    ...contacts
      .filter((c) => c.on <= rec.asOf)
      .map((c) => ({ kind: "email" as const, at: c.createdAt ?? c.on, by: c.by, tenantId: c.tenantId, tone: c.tone ?? null, channel: c.channel ?? "rumli" })),
    ...resolutions
      .filter((r) => byId.has(r.paymentId))
      .map((r) => ({ kind: "placed" as const, at: r.createdAt, by: r.by, tenantId: r.tenantId, payment: byId.get(r.paymentId)! })),
    ...rejections
      .filter((r) => byId.has(r.paymentId))
      .map((r) => ({ kind: "ruled_out" as const, at: r.createdAt, by: r.by, tenantId: r.tenantId, payment: byId.get(r.paymentId)! })),
    ...snoozes.map((s) => ({ kind: "snoozed" as const, at: s.createdAt ?? rec.asOf, by: s.by, tenantId: s.tenantId, label: s.label })),
    ...comments
      .filter((t) => !t.resolved)
      .flatMap((t) => [t.root, ...t.replies])
      .map((c) => ({ kind: "comment" as const, at: c.createdAt, by: c.by, tenantId: c.tenantId, text: c.text, reply: c.parentId != null })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const since = addDays(rec.asOf, -days);
  const placedByPerson = new Set(resolutions.map((r) => r.paymentId));
  const matchedOn = new Map<string, number>();
  for (const m of rec.matches) {
    const p = byId.get(m.paymentId);
    if (!p || placedByPerson.has(p.id) || p.booked_at <= since || p.booked_at > rec.asOf) continue;
    matchedOn.set(p.booked_at, (matchedOn.get(p.booked_at) ?? 0) + 1);
  }
  const checkOn = new Map<string, number>();
  for (const u of rec.unmatched) {
    if (u.payment.booked_at <= since || u.payment.booked_at > rec.asOf || !u.candidates.length) continue;
    checkOn.set(u.payment.booked_at, (checkOn.get(u.payment.booked_at) ?? 0) + 1);
  }
  const bank: FeedItem[] = [...new Set([...matchedOn.keys(), ...checkOn.keys()])]
    .sort()
    .reverse()
    .map((d) => ({ kind: "bank" as const, at: d, matched: matchedOn.get(d) ?? 0, toCheck: checkOn.get(d) ?? 0 }));

  return [...people, ...bank].slice(0, limit);
}

import { describe, expect, it } from "vitest";
import invoicesJson from "../../data/invoices.json";
import paymentsJson from "../../data/payments.json";
import { reconcile } from "./reconcile";
import { buildQueue } from "./queue";
import { buildLateList, recentContact } from "./chase";
import { draftFacts, draftReminder, suggestTone, whyDraft } from "./draft";
import { needsAttention } from "./attention";
import { buildFeed } from "./activity";
import { buildOverview } from "./overview";
import { addDays } from "./ledger";
import type { Invoice, Payment } from "./types";

const invoices = invoicesJson as Invoice[];
const payments = paymentsJson as Payment[];
const rec = reconcile({ invoices, payments });
const asOf = rec.asOf;
const id = (name: string) => [...rec.tenants.values()].find((t) => t.name === name)!.id;
const ledger = (name: string) => rec.ledgers.find((l) => l.tenant.name === name)!;

describe("buildLateList: who to chase", () => {
  const list = buildLateList({ rec, contacts: [], me: "Sarah" });

  it("lists everyone who owes money, and the totals agree with the rows", () => {
    expect(list.rows.length).toBe(rec.ledgers.filter((l) => l.overdue > 0).length);
    expect(list.summary.outstanding).toBe(list.rows.reduce((s, r) => s + r.ledger.overdue, 0));
    expect(list.summary.notContacted).toBe(list.rows.length);
  });

  it("puts clean not-contacted tenants first, then those with a payment to check, longest late first", () => {
    const flags = list.rows.map((r) => r.possiblePayment);
    expect(flags.indexOf(true)).toBeGreaterThan(0);
    expect(flags.slice(flags.indexOf(true)).every(Boolean)).toBe(true);
    const clean = list.rows.filter((r) => !r.possiblePayment).map((r) => r.ledger.daysOverdue);
    expect(clean).toEqual([...clean].sort((a, b) => b - a));
  });

  it("leaves tenants with a possible payment out of the batch", () => {
    expect(list.batch.every((r) => !r.possiblePayment)).toBe(true);
    expect(list.batch.length).toBe(list.rows.filter((r) => !r.possiblePayment).length);
  });

  it("reads the state from the log: emailed, snoozed, or locked by a colleague", () => {
    const karen = id("Karen Nowak");
    const piotr = id("Piotr Sørensen");
    const elena = list.batch[2].ledger.tenant.id;
    const l = buildLateList({
      rec,
      me: "Sarah",
      contacts: [{ tenantId: karen, by: "Jonas", on: addDays(asOf, -2), channel: "rumli", tone: "friendly" }],
      snoozes: [{ tenantId: piotr, until: addDays(asOf, 7), label: "Follow up on 20 Oct", by: "Sarah" }],
      locks: new Map([[elena, { by: "Jonas", since: 0 }]]),
    });
    const state = (t: string) => l.rows.find((r) => r.ledger.tenant.id === t)!.state;
    expect(state(karen)).toBe("contacted");
    expect(state(piotr)).toBe("snoozed");
    expect(state(elena)).toBe("locked");
    expect(l.batch.map((r) => r.ledger.tenant.id)).not.toContain(elena);
    expect(l.rows.at(-1)!.ledger.tenant.id).toBe(piotr); // snoozed last
  });

  it("your own open draft doesn't lock you out", () => {
    const t = list.batch[0].ledger.tenant.id;
    const l = buildLateList({ rec, contacts: [], me: "Sarah", locks: new Map([[t, { by: "Sarah", since: 0 }]]) });
    expect(l.rows.find((r) => r.ledger.tenant.id === t)!.state).toBe("not_contacted");
  });
});

describe("recentContact: the send-time check", () => {
  const contacts = [{ tenantId: "T001", by: "Jonas", on: addDays(asOf, -2) }];
  it("finds an email from 2 days ago, not one from 5 days ago", () => {
    expect(recentContact("T001", contacts, asOf)).toMatchObject({ by: "Jonas", daysAgo: 2 });
    expect(recentContact("T001", [{ ...contacts[0], on: addDays(asOf, -5) }], asOf)).toBeNull();
  });
});

describe("drafts", () => {
  it("suggests the tone from the reminders so far and how late", () => {
    const louise = ledger("Louise Hansen");
    const fresh = (l: typeof louise, n: number) => draftFacts({ ...l, daysOverdue: 12 }, n, null, asOf);
    expect(suggestTone(fresh(louise, 0))).not.toBe("final");
    expect(suggestTone(fresh(louise, 1))).toBe("firm");
    expect(suggestTone(fresh(louise, 2))).toBe("final");
    expect(suggestTone(draftFacts(ledger("Piotr Sørensen"), 0, null, asOf))).toBe("final"); // >30 days
  });

  it("always names the amount, the invoice numbers, the reference and 'already paid?'", () => {
    const f = draftFacts(ledger("Piotr Sørensen"), 0, null, asOf);
    for (const tone of ["friendly", "firm", "final"] as const) {
      const { body, subject } = draftReminder(f, { tone, plan: false, user: "Sarah" });
      expect(body).toContain(f.overdue.toLocaleString("da-DK"));
      for (const o of f.open) expect(body).toContain(o.id);
      expect(body).toMatch(/payment reference/);
      expect(body).toMatch(/Already paid\?/);
      expect(body).toMatch(/Sarah, Rumli Property Management/);
      expect(subject.length).toBeGreaterThan(5);
    }
  });

  it("only firm and final notices have a pay-by date; only final says 'on behalf of the owner'", () => {
    const f = draftFacts(ledger("Piotr Sørensen"), 0, null, asOf);
    const text = (tone: "friendly" | "firm" | "final") => draftReminder(f, { tone, plan: false, user: "Sarah" }).body;
    expect(text("friendly")).not.toMatch(/ by \d/);
    expect(text("firm")).toMatch(/ by \d/);
    expect(text("final")).toMatch(/on behalf of the owner/);
    expect(text("firm")).not.toMatch(/on behalf of the owner/);
  });

  it("adds a payment plan paragraph only when asked, and never mentions fees", () => {
    const f = draftFacts(ledger("Piotr Sørensen"), 0, null, asOf);
    expect(draftReminder(f, { tone: "final", plan: true, user: "Sarah" }).body).toMatch(/payment plan/);
    expect(draftReminder(f, { tone: "final", plan: false, user: "Sarah" }).body).not.toMatch(/payment plan/);
    expect(draftReminder(f, { tone: "final", plan: true, user: "Sarah" }).body).not.toMatch(/fee|interest|court/i);
  });

  it("explains itself", () => {
    const why = whyDraft(draftFacts(ledger("Piotr Sørensen"), 0, null, asOf));
    expect(why[0]).toMatch(/days late/);
    expect(why.some((l) => /Final notice/.test(l))).toBe(true);
  });
});

describe("needsAttention: sorted by what's most likely to cost money", () => {
  const queue = buildQueue({ rec, invoices, contacts: [], owners: new Map() });
  const rows = buildLateList({ rec, contacts: [], me: "Sarah" }).rows;
  const items = needsAttention({ rows, checkPayments: queue.checkPayments, asOf });

  it("puts the unplaced payments on the list, ranked by the biggest debt they might cover", () => {
    expect(items.some((i) => i.kind === "payments")).toBe(true);
    expect(items.map((i) => i.impact)).toEqual([...items.map((i) => i.impact)].sort((a, b) => b - a));
  });

  it("leaves out tenants someone is already on", () => {
    const t = items.find((i) => i.tenantId)!.tenantId!;
    const locked = buildLateList({ rec, contacts: [], me: "Sarah", locks: new Map([[t, { by: "Jonas", since: 0 }]]) }).rows;
    expect(needsAttention({ rows: locked, checkPayments: queue.checkPayments, asOf }).map((i) => i.tenantId)).not.toContain(t);
  });
});

describe("reconcile: 'Not theirs'", () => {
  it("stops suggesting a ruled-out tenant for that payment", () => {
    const louise = id("Louise Hansen");
    const u = rec.unmatched.find((x) => x.payment.reference === "husleje hansen" && x.candidates.includes(louise))!;
    const after = reconcile({ invoices, payments, rejections: [{ paymentId: u.payment.id, tenantId: louise }] });
    expect(after.unmatched.find((x) => x.payment.id === u.payment.id)!.candidates).not.toContain(louise);
  });
});

describe("buildFeed and the 7-day line", () => {
  it("shows people's actions first, then the bank sync by day", () => {
    const feed = buildFeed({
      rec,
      payments,
      contacts: [{ tenantId: "T001", by: "Jonas", on: asOf, createdAt: "2026-12-09T09:00:00Z", channel: "rumli", tone: "firm" }],
      resolutions: [],
      rejections: [],
      snoozes: [],
    });
    expect(feed[0]).toMatchObject({ kind: "email", by: "Jonas", tone: "firm" });
    expect(feed.slice(1).every((f) => f.kind === "bank")).toBe(true);
  });

  it("counts units paid within 7 days of the due date", () => {
    const o = buildOverview({ rec, queue: buildQueue({ rec, invoices, contacts: [], owners: new Map() }), payments, contacts: [] });
    for (const m of o.months) expect(m.within7).toBeLessThanOrEqual(m.onTime + m.late);
    expect(o.months[0].within7).toBeGreaterThan(o.thisMonth.within7);
  });
});

import { buildThreads, isAnchor, openCounts, waitingOn, type Comment } from "./comments";

describe("comments: pinned, threaded, resolvable", () => {
  const c = (id: number, by: string, at: string, extra: Partial<Comment> = {}): Comment => ({
    id, tenantId: "T072", by, text: `c${id}`, createdAt: at, anchor: "invoice:INV-0862", parentId: null, resolvedAt: null, resolvedBy: null, ...extra,
  });
  const comments = [
    c(1, "Sarah", "2026-10-13T09:00:00Z"),
    c(2, "Jonas", "2026-10-13T10:00:00Z", { parentId: 1 }),
    c(3, "Jonas", "2026-10-12T08:00:00Z", { anchor: "tenant", resolvedAt: "2026-10-12T09:00:00Z", resolvedBy: "Sarah" }),
    c(4, "Jonas", "2026-10-13T11:00:00Z", { anchor: "bogus" }),
  ];

  it("groups replies under their comment and keeps what it's pinned to", () => {
    const t = buildThreads(comments, "T072");
    expect(t.map((x) => [x.root.id, x.anchor, x.replies.map((r) => r.id), x.resolved])).toEqual([
      [4, "tenant", [], false], // an unknown anchor falls back to the tenant
      [1, "invoice:INV-0862", [2], false],
      [3, "tenant", [], true],
    ]);
    expect(t[1].people).toEqual(["Sarah", "Jonas"]);
  });

  it("counts only open threads, per tenant and per pin", () => {
    const { byTenant, byAnchor } = openCounts(buildThreads(comments));
    expect(byTenant.get("T072")).toBe(2);
    expect(byAnchor.get("T072|invoice:INV-0862")).toBe(1);
    expect(byAnchor.get("T072|tenant")).toBe(1);
  });

  it("knows whose turn it is: Jonas replied last, so Sarah owes an answer", () => {
    const t = buildThreads(comments);
    expect(waitingOn(t, "Sarah").map((x) => x.root.id)).toEqual([4, 1]);
    expect(waitingOn(t, "Jonas")).toEqual([]);
  });

  it("accepts only known anchors", () => {
    expect(["tenant", "invoice:INV-1", "payment:P9", "email:5"].every(isAnchor)).toBe(true);
    expect(["email:x", "foo:1", "", null].some((a) => isAnchor(a))).toBe(false);
  });
});

import { readCheck, type PaymentCheck, type Suggestion } from "./queue";

describe("readCheck: one clear match, or a tie said once", () => {
  const sug = (id: string, score: number, signals: Suggestion["signals"]): Suggestion => ({
    tenant: { id, name: id, address: "", rent: 7200 }, overdue: 7200, score, why: [], signals, openInvoices: 1, daysOverdue: 12,
  });
  const check = (s: Suggestion[]): PaymentCheck => ({ payment: { id: "P", booked_at: "2026-09-01", amount: 7200, reference: "rent", invoice_id: null }, reason: "no_identity", suggestions: s });

  it("a single best fit is a clear match; weaker fits are kept as others", () => {
    const r = readCheck(check([sug("A", 3, ["exact_amount", "free_text"]), sug("B", 2, ["exact_amount"])]));
    expect([r.kind, r.candidates.map((s) => s.tenant.id), r.others.map((s) => s.tenant.id)]).toEqual(["one", ["A"], ["B"]]);
  });

  it("a tie lists every tied tenant and says their shared reasons once", () => {
    const r = readCheck(check([sug("A", 3, ["exact_amount", "free_text"]), sug("B", 3, ["exact_amount", "month"]), sug("C", 3, ["exact_amount", "free_text"]), sug("D", 1, ["free_text"])]));
    expect(r.kind).toBe("tie");
    expect(r.candidates.map((s) => s.tenant.id)).toEqual(["A", "B", "C"]); // all of them, not "A or B or 1 more"
    expect(r.shared).toEqual(["exact_amount"]);
    expect(r.others.map((s) => s.tenant.id)).toEqual(["D"]);
  });
});

import { monthInvoices } from "./overview";

describe("monthInvoices: who is behind each part of the month's bar", () => {
  const o = buildOverview({ rec, queue: buildQueue({ rec, invoices, contacts: [], owners: new Map() }), payments, contacts: [] });
  const m = o.thisMonth;
  const list = (s: "onTime" | "late" | "unpaid") => monthInvoices(m.period, rec.ledgers, s, asOf);

  it("lists exactly as many invoices as the bar counts, with no one twice", () => {
    expect([list("onTime").length, list("late").length, list("unpaid").length]).toEqual([m.onTime, m.late, m.unpaid]);
    const ids = [...list("onTime"), ...list("late"), ...list("unpaid")].map((r) => r.invoiceId);
    expect(new Set(ids).size).toBe(m.units);
  });

  it("paid late means after the due date; unpaid ones still owe money and come biggest first", () => {
    expect(list("late").every((r) => r.settledOn && r.daysLate > 0)).toBe(true);
    const unpaid = list("unpaid");
    expect(unpaid.every((r) => r.settledOn === null && r.remaining > 0)).toBe(true);
    expect(unpaid.map((r) => r.remaining)).toEqual([...unpaid.map((r) => r.remaining)].sort((a, b) => b - a));
  });
});

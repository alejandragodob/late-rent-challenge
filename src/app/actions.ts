"use server";

import { isAnchor } from "@/domain/comments";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, ensureSchema, schema } from "@/db/client";
import { recentContact } from "@/domain/chase";
import type { Tone } from "@/domain/queue";
import { invoices, loadContacts, loadState, resolveAsOf, resolveMe, TEAM, type Member } from "@/server/state";
import { locks, release, touch } from "@/server/presence";

const tenantName = (id: string) => invoices.find((i) => i.tenant_id === id)?.tenant ?? id;
const first = (id: string) => tenantName(id).split(" ")[0];
const now = () => new Date().toISOString();
/** Your own email can be taken back for this long (in production: a send delay, not a recall). */
const UNDO_MINUTES = 10;

/** Where the action came from: path + query, as the page put it in the form. */
function retOf(form: FormData) {
  const ret = String(form.get("ret") ?? "/");
  return new URL(ret.startsWith("/") ? ret : "/", "http://x");
}

/** Who did it: whoever is signed in on the page the action came from (`as` in its URL). */
async function actor(form: FormData): Promise<Member> {
  await ensureSchema();
  return resolveMe(retOf(form).searchParams.get("as"));
}

/** Back to the page, with some params changed (null removes one). Something changed, so other screens refresh. */
function back(form: FormData, set: Record<string, string | null> = {}, to?: string): never {
  const from = retOf(form);
  const target = to ? new URL(to, "http://x") : from;
  for (const k of ["as", "asOf"]) if (from.searchParams.get(k)) target.searchParams.set(k, from.searchParams.get(k)!);
  for (const k of ["sent", "snoozed", "notice", "confirm"]) if (!(k in set)) target.searchParams.delete(k);
  for (const [k, v] of Object.entries(set)) {
    if (v === null) target.searchParams.delete(k);
    else target.searchParams.set(k, v);
  }
  touch();
  redirect(`${target.pathname}${target.search}`);
}

export type SendState = {
  error?: string;
  /**
   * The send-time check, answered with one "Send anyway": someone emailed this tenant a few
   * days ago, and/or a payment Rumli couldn't place might be theirs.
   */
  confirm?: {
    recent?: { by: string; on: string; daysAgo: number };
    payment?: { amount: number; bookedAt: string; reference: string };
  };
};

/**
 * Send and log. Re-reads the log and the bank at the moment of sending (D6): if anyone
 * emailed this tenant in the last 5 days, or an unplaced payment might be theirs, the
 * person is asked first. If a colleague holds the draft
 * lock, it's refused. On success the email is logged automatically, the lock goes, and
 * the panel moves to the next tenant (batch) or closes with an Undo toast.
 */
export async function sendReminder(_: SendState, form: FormData): Promise<SendState> {
  const by = await actor(form);
  const tenantId = String(form.get("tenantId"));
  const on = resolveAsOf(retOf(form).searchParams.get("asOf") ?? "");
  const subject = String(form.get("subject") ?? "").trim();
  const body = String(form.get("body") ?? "").trim();
  const tone = String(form.get("tone")) as Tone;
  if (!subject || !body) return { error: "Subject and message can't be empty." };

  const holder = locks().get(tenantId);
  if (holder && holder.by !== by) return { error: `${holder.by} opened a draft for ${first(tenantId)} first. Nothing was sent.` };

  if (form.get("confirm") !== "1") {
    const recent = recentContact(tenantId, await loadContacts(), on);
    // The incident in Sarah's message: the tenant had already paid. Read the bank again now.
    const { queue } = await loadState(on, by);
    const maybe = queue.checkPayments.find((c) => c.suggestions.some((s) => s.tenant.id === tenantId));
    if (recent || maybe) {
      return {
        confirm: {
          recent: recent ? { by: recent.by === by ? "You" : recent.by, on: recent.on, daysAgo: recent.daysAgo } : undefined,
          payment: maybe ? { amount: maybe.payment.amount, bookedAt: maybe.payment.booked_at, reference: maybe.payment.reference } : undefined,
        },
      };
    }
  }

  const [row] = await db
    .insert(schema.contacts)
    .values({
      tenantId,
      by,
      on,
      note: body,
      subject,
      tone: ["friendly", "firm", "final"].includes(tone) ? tone : null,
      channel: "rumli",
      createdAt: now(),
    })
    .returning({ id: schema.contacts.id });
  await db.delete(schema.snoozes).where(eq(schema.snoozes.tenantId, tenantId));
  release(by);

  const next = String(form.get("next") ?? "");
  back(form, next ? { sent: String(row.id) } : { sent: String(row.id), draft: null }, next || undefined);
}

/** "Emailed outside Rumli? Log it": the same log entry, marked as sent elsewhere. */
export async function logManual(form: FormData) {
  const by = await actor(form);
  const tenantId = String(form.get("tenantId"));
  const on = resolveAsOf(retOf(form).searchParams.get("asOf") ?? "");
  const note = String(form.get("note") ?? "").trim() || null;
  const [row] = await db
    .insert(schema.contacts)
    .values({ tenantId, by, on, note, channel: "manual", createdAt: now() })
    .returning({ id: schema.contacts.id });
  back(form, { sent: String(row.id) });
}

/** Undo your own email, within the undo window. */
export async function undoContact(form: FormData) {
  const by = await actor(form);
  const id = Number(form.get("id"));
  const [c] = await db.select().from(schema.contacts).where(eq(schema.contacts.id, id));
  if (!c || c.by !== by || Date.now() - Date.parse(c.createdAt) > UNDO_MINUTES * 60_000) {
    back(form, { notice: "Too late to undo: it's in the log." });
  }
  await db.delete(schema.contacts).where(eq(schema.contacts.id, id));
  back(form, { notice: `Undone: the email to ${tenantName(c.tenantId)} is out of the log.` });
}

/** "Remind us on 20 Oct instead": park the tenant until then. */
export async function snooze(form: FormData) {
  const by = await actor(form);
  const tenantId = String(form.get("tenantId"));
  const until = String(form.get("until"));
  const nice = new Date(`${until}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) back(form, { notice: "Pick a date first." });
  const label = String(form.get("label") || (form.get("reason") === "promise" ? `Promised to pay by ${nice}` : `Follow up on ${nice}`));
  await db
    .insert(schema.snoozes)
    .values({ tenantId, until, label, by, createdAt: now() })
    .onConflictDoUpdate({ target: schema.snoozes.tenantId, set: { until, label, by, createdAt: now() } });
  release(by);
  const next = String(form.get("next") ?? "");
  back(form, next ? { snoozed: tenantId } : { snoozed: tenantId, draft: null }, next || undefined);
}

export async function unsnooze(form: FormData) {
  await actor(form);
  const tenantId = String(form.get("tenantId"));
  await db.delete(schema.snoozes).where(eq(schema.snoozes.tenantId, tenantId));
  back(form, { notice: `${tenantName(tenantId)} is back on the list.` });
}

/** "Yes, it's Louise's": a person places the payment (never the amount alone, D2). */
export async function confirmPayment(form: FormData) {
  const by = await actor(form);
  const paymentId = String(form.get("paymentId"));
  const tenantId = String(form.get("tenantId"));
  await db
    .insert(schema.paymentResolutions)
    .values({ paymentId, tenantId, by, createdAt: now() })
    .onConflictDoUpdate({ target: schema.paymentResolutions.paymentId, set: { tenantId, by, createdAt: now() } });
  back(form, { notice: `Placed on ${tenantName(tenantId)}'s account. Their balance is updated.` });
}

/** "Not theirs": rule one or more tenants out for this payment. They stay late. */
export async function rejectPayment(form: FormData) {
  const by = await actor(form);
  const paymentId = String(form.get("paymentId"));
  const ids = form.getAll("tenantId").map(String);
  for (const tenantId of ids) {
    await db.insert(schema.paymentRejections).values({ paymentId, tenantId, by, createdAt: now() }).onConflictDoNothing();
  }
  back(form, { notice: `Noted: not ${ids.length > 2 ? `${ids.slice(0, -1).map(first).join(", ")} or ${first(ids.at(-1)!)}` : ids.map(first).join(" or ")}'s. ${ids.length === 1 ? "They stay" : ids.length === 2 ? "Both stay" : "They all stay"} on the late list.` });
}

/** A second invoice for the same month: copy or real? (D8) */
export async function reviewInvoice(form: FormData) {
  const by = await actor(form);
  const invoiceId = String(form.get("invoiceId"));
  const verdict = String(form.get("verdict")) === "valid" ? "valid" : "duplicate";
  await db
    .insert(schema.invoiceReviews)
    .values({ invoiceId, verdict, by, createdAt: now() })
    .onConflictDoUpdate({ target: schema.invoiceReviews.invoiceId, set: { verdict, by, createdAt: now() } });
  back(form, { notice: `${invoiceId} marked as ${verdict === "valid" ? "a real invoice" : "a copy"}.` });
}

/** A comment, pinned to an invoice, a payment, an email or the tenant; or a reply in a thread. */
export async function addComment(form: FormData) {
  const by = await actor(form);
  const tenantId = String(form.get("tenantId"));
  const text = String(form.get("text") ?? "").trim();
  const parentId = Number(form.get("parentId")) || null;
  const rawAnchor = String(form.get("anchor") ?? "tenant");
  const anchor = isAnchor(rawAnchor) ? rawAnchor : "tenant";
  if (!text) back(form, { notice: "Write something first." });
  await db.insert(schema.notes).values({ tenantId, by, text, anchor, parentId, createdAt: now() });
  // Reopen a resolved thread when someone replies to it.
  if (parentId) await db.update(schema.notes).set({ resolvedAt: null, resolvedBy: null }).where(eq(schema.notes.id, parentId));
  back(form, { notice: parentId ? "Reply added." : `Comment added. ${TEAM.filter((m) => m !== by).join(", ")} can see it.` });
}

/** Resolve a thread (anyone in the team can), or reopen it. */
export async function resolveThread(form: FormData) {
  const by = await actor(form);
  const id = Number(form.get("id"));
  const reopen = form.get("reopen") === "1";
  await db
    .update(schema.notes)
    .set(reopen ? { resolvedAt: null, resolvedBy: null } : { resolvedAt: now(), resolvedBy: by })
    .where(eq(schema.notes.id, id));
  back(form, { notice: reopen ? "Thread reopened." : "Resolved." });
}

/** Delete your own comment (and, for a thread's first comment, its replies). */
export async function deleteComment(form: FormData) {
  const by = await actor(form);
  const id = Number(form.get("id"));
  const [row] = await db.select().from(schema.notes).where(and(eq(schema.notes.id, id), eq(schema.notes.by, by)));
  if (row) {
    await db.delete(schema.notes).where(eq(schema.notes.parentId, id));
    await db.delete(schema.notes).where(eq(schema.notes.id, id));
  }
  back(form);
}

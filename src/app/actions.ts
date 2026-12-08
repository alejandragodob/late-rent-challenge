"use server";

import { redirect } from "next/navigation";
import { db, ensureSchema, schema } from "@/db/client";
import { contactConflict } from "@/domain/queue";
import { loadContacts, ME, resolveAsOf, TEAM } from "@/server/state";
import { invoices } from "@/server/state";

const tenantName = (id: string) => invoices.find((i) => i.tenant_id === id)?.tenant ?? id;
const now = () => new Date().toISOString();

/**
 * There's no "who are you" mode: the page is the same for everyone. The name comes
 * with the action itself ("Sarah sent it"), because that's the fact worth recording.
 */
async function named(form: FormData): Promise<string> {
  const by = String(form.get("by") ?? "");
  if (!TEAM.includes(by as (typeof TEAM)[number])) back(form, "Say who did it.", "bad");
  await ensureSchema();
  return by;
}

/** Checks are shared work: the decision is recorded, not a person's name. */
const SHARED = "team";

/** Return to the screen the person was on (view, filter, selection), with a message. */
function back(form: FormData, notice?: string, tone: "ok" | "bad" = "ok"): never {
  const params = new URLSearchParams(String(form.get("ret") ?? ""));
  params.delete("notice");
  params.delete("tone");
  if (notice) params.set("notice", notice);
  if (tone === "bad") params.set("tone", "bad");
  redirect(`/?${params}`);
}

export async function logContact(form: FormData) {
  const by = await named(form);
  const tenantId = String(form.get("tenantId"));
  // The app's "today" (last bank booking, unless the person moved the date).
  const on = resolveAsOf(String(form.get("asOf") ?? ""));
  const note = String(form.get("note") ?? "").trim() || null;

  // The guard: re-checked on the server at the moment of writing, so two people
  // working from the same screen can't both send a reminder.
  const conflict = contactConflict(tenantId, on, await loadContacts());
  if (conflict) {
    const who = conflict.by === ME ? "you" : conflict.by;
    back(form, `Not logged: ${who} already wrote to ${tenantName(tenantId)} on ${new Date(conflict.on).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}.`, "bad");
  }

  await db.insert(schema.contacts).values({ tenantId, by, on, note, createdAt: now() });
  // Ownership doesn't move when someone writes: every tenant already has an owner (D7).
  back(form, by === ME ? `Message to ${tenantName(tenantId)} opened in Gmail and logged.` : `Logged: ${by} wrote to ${tenantName(tenantId)}.`);
}

export async function resolvePayment(form: FormData) {
  await ensureSchema();
  const by = SHARED;
  const paymentId = String(form.get("paymentId"));
  const tenantId = String(form.get("tenantId") ?? "") || null;
  await db.insert(schema.paymentResolutions)
    .values({ paymentId, tenantId, by, createdAt: now() })
    .onConflictDoUpdate({ target: schema.paymentResolutions.paymentId, set: { tenantId, by, createdAt: now() } })
  back(
    form,
    tenantId ? `${paymentId} assigned to ${tenantName(tenantId)}.` : `${paymentId} marked as not rent.`,
  );
}

export async function reviewInvoice(form: FormData) {
  await ensureSchema();
  const by = SHARED;
  const invoiceId = String(form.get("invoiceId"));
  const verdict = String(form.get("verdict")) === "valid" ? "valid" : "duplicate";
  await db.insert(schema.invoiceReviews)
    .values({ invoiceId, verdict, by, createdAt: now() })
    .onConflictDoUpdate({ target: schema.invoiceReviews.invoiceId, set: { verdict, by, createdAt: now() } })
  back(form, `${invoiceId} marked as ${verdict === "valid" ? "a real invoice" : "a duplicate"}.`);
}

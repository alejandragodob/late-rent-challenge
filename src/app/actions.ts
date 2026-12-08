"use server";

import { redirect } from "next/navigation";
import { db, ensureSchema, schema } from "@/db/client";
import { contactConflict } from "@/domain/queue";
import { loadContacts, resolveAsOf, resolveMe, TEAM, type Member } from "@/server/state";
import { invoices } from "@/server/state";
import { touch } from "@/server/presence";

const tenantName = (id: string) => invoices.find((i) => i.tenant_id === id)?.tenant ?? id;
const now = () => new Date().toISOString();

/** Who is signed in on the screen the action came from (the `as` in its URL). */
const signedIn = (form: FormData): Member => resolveMe(new URLSearchParams(String(form.get("ret") ?? "")).get("as"));

/** Every action records who did it, so the team's Activity can say "Jonas placed it". */
async function named(form: FormData): Promise<Member> {
  const by = String(form.get("by") ?? "") || signedIn(form);
  if (!TEAM.includes(by as Member)) back(form, "Say who did it.", "bad");
  await ensureSchema();
  return by as Member;
}

/** Return to the screen the person was on (view, filter, selection), with a message. */
function back(form: FormData, notice?: string, tone: "ok" | "bad" = "ok"): never {
  if (tone === "ok") touch();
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
    const who = conflict.by === by ? "you" : conflict.by;
    back(form, `Not logged: ${who} already wrote to ${tenantName(tenantId)} on ${new Date(conflict.on).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}.`, "bad");
  }

  await db.insert(schema.contacts).values({ tenantId, by, on, note, createdAt: now() });
  // Ownership doesn't move when someone writes: every tenant already has an owner (D7).
  back(form, by === signedIn(form) ? `Logged: you wrote to ${tenantName(tenantId)}. The team can see it.` : `Logged: ${by} wrote to ${tenantName(tenantId)}.`);
}

export async function resolvePayment(form: FormData) {
  const by = await named(form);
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
  const by = await named(form);
  const invoiceId = String(form.get("invoiceId"));
  const verdict = String(form.get("verdict")) === "valid" ? "valid" : "duplicate";
  await db.insert(schema.invoiceReviews)
    .values({ invoiceId, verdict, by, createdAt: now() })
    .onConflictDoUpdate({ target: schema.invoiceReviews.invoiceId, set: { verdict, by, createdAt: now() } })
  back(form, `${invoiceId} marked as ${verdict === "valid" ? "a real invoice" : "a duplicate"}.`);
}

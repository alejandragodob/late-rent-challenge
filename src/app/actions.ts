"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, ensureSchema, schema } from "@/db/client";
import { contactConflict } from "@/domain/queue";
import { loadContacts, resolveAsOf, TEAM } from "@/server/state";
import { invoices } from "@/server/state";

const tenantName = (id: string) => invoices.find((i) => i.tenant_id === id)?.tenant ?? id;
const now = () => new Date().toISOString();

async function currentUser(): Promise<string> {
  const user = (await cookies()).get("user")?.value;
  if (!user || !TEAM.includes(user as (typeof TEAM)[number])) redirect("/?notice=Pick+who+you+are+first");
  await ensureSchema();
  return user;
}

/** Return to the screen the person was on (view, section, selection), with a message. */
function back(form: FormData, notice?: string, tone: "ok" | "bad" = "ok"): never {
  const params = new URLSearchParams(String(form.get("ret") ?? ""));
  params.delete("notice");
  params.delete("tone");
  if (notice) params.set("notice", notice);
  if (tone === "bad") params.set("tone", "bad");
  redirect(`/?${params}`);
}

export async function setUser(form: FormData) {
  (await cookies()).set("user", String(form.get("user")), { path: "/", maxAge: 60 * 60 * 24 * 365 });
  // Picking who you are opens your own day.
  const params = new URLSearchParams(String(form.get("ret") ?? ""));
  params.set("view", "mine");
  form.set("ret", params.toString());
  back(form);
}

export async function logContact(form: FormData) {
  const by = await currentUser();
  const tenantId = String(form.get("tenantId"));
  // The app's "today" (last bank booking, unless the person moved the date).
  const on = resolveAsOf(String(form.get("asOf") ?? ""));
  const note = String(form.get("note") ?? "").trim() || null;

  // The guard: re-checked on the server at the moment of writing, so two people
  // working from the same screen can't both send a reminder.
  const conflict = contactConflict(tenantId, on, await loadContacts());
  if (conflict) {
    back(form, `Not logged: ${conflict.by} already contacted ${tenantName(tenantId)} on ${new Date(conflict.on).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}.`, "bad");
  }

  await db.insert(schema.contacts).values({ tenantId, by, on, note, createdAt: now() });
  // Whoever sends the first reminder owns the follow-up, unless someone already does.
  await db.insert(schema.owners).values({ tenantId, owner: by }).onConflictDoNothing();
  back(form, `Logged: ${by} contacted ${tenantName(tenantId)}.`);
}

export async function claimTenant(form: FormData) {
  const by = await currentUser();
  const tenantId = String(form.get("tenantId"));
  await db.insert(schema.owners)
    .values({ tenantId, owner: by })
    .onConflictDoUpdate({ target: schema.owners.tenantId, set: { owner: by } })
  back(form, `${by} now owns ${tenantName(tenantId)}.`);
}

export async function resolvePayment(form: FormData) {
  const by = await currentUser();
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
  const by = await currentUser();
  const invoiceId = String(form.get("invoiceId"));
  const verdict = String(form.get("verdict")) === "valid" ? "valid" : "duplicate";
  await db.insert(schema.invoiceReviews)
    .values({ invoiceId, verdict, by, createdAt: now() })
    .onConflictDoUpdate({ target: schema.invoiceReviews.invoiceId, set: { verdict, by, createdAt: now() } })
  back(form, `${invoiceId} marked as ${verdict === "valid" ? "a real invoice" : "a duplicate"}.`);
}

"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, ensureSchema, schema } from "@/db/client";
import { contactConflict } from "@/domain/queue";
import { loadContacts, TEAM } from "@/server/state";
import { invoices } from "@/server/state";

const tenantName = (id: string) => invoices.find((i) => i.tenant_id === id)?.tenant ?? id;
const now = () => new Date().toISOString();

async function currentUser(): Promise<string> {
  const user = (await cookies()).get("user")?.value;
  if (!user || !TEAM.includes(user as (typeof TEAM)[number])) redirect("/?notice=Pick+who+you+are+first");
  await ensureSchema();
  return user;
}

function back(asOf: string, notice?: string): never {
  const params = new URLSearchParams();
  if (asOf) params.set("asOf", asOf);
  if (notice) params.set("notice", notice);
  redirect(`/?${params}`);
}

export async function setUser(form: FormData) {
  (await cookies()).set("user", String(form.get("user")), { path: "/", maxAge: 60 * 60 * 24 * 365 });
  back(String(form.get("asOf") ?? ""));
}

export async function logContact(form: FormData) {
  const by = await currentUser();
  const tenantId = String(form.get("tenantId"));
  const on = String(form.get("asOf"));
  const note = String(form.get("note") ?? "").trim() || null;

  // The guard: re-checked on the server at the moment of writing, so two people
  // working from the same screen can't both send a reminder.
  const conflict = contactConflict(tenantId, on, await loadContacts());
  if (conflict) {
    back(on, `Not logged: ${conflict.by} already contacted ${tenantName(tenantId)} on ${conflict.on}.`);
  }

  await db.insert(schema.contacts).values({ tenantId, by, on, note, createdAt: now() });
  // Whoever sends the first reminder owns the follow-up, unless someone already does.
  await db.insert(schema.owners).values({ tenantId, owner: by }).onConflictDoNothing();
  back(on, `Logged: ${by} contacted ${tenantName(tenantId)}.`);
}

export async function claimTenant(form: FormData) {
  const by = await currentUser();
  const tenantId = String(form.get("tenantId"));
  await db.insert(schema.owners)
    .values({ tenantId, owner: by })
    .onConflictDoUpdate({ target: schema.owners.tenantId, set: { owner: by } })
  back(String(form.get("asOf")), `${by} now owns ${tenantName(tenantId)}.`);
}

export async function resolvePayment(form: FormData) {
  const by = await currentUser();
  const paymentId = String(form.get("paymentId"));
  const tenantId = String(form.get("tenantId") ?? "") || null;
  await db.insert(schema.paymentResolutions)
    .values({ paymentId, tenantId, by, createdAt: now() })
    .onConflictDoUpdate({ target: schema.paymentResolutions.paymentId, set: { tenantId, by, createdAt: now() } })
  back(
    String(form.get("asOf")),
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
  back(String(form.get("asOf")), `${invoiceId} marked as ${verdict === "valid" ? "a real invoice" : "a duplicate"}.`);
}

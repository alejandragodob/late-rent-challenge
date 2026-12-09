import Link from "next/link";
import { AlertTriangle, ChevronDown, FileWarning, Sparkles } from "lucide-react";
import { readCheck, type PaymentCheck, type Signal, type Suggestion } from "@/domain/queue";
import type { DuplicateCheck } from "@/domain/duplicates";
import { buttonVariants } from "@/components/ui/button";
import { confirmPayment, rejectPayment, reviewInvoice } from "../actions";
import { Ret } from "./chase";
import { TenantAvatar, UnknownSender } from "./tenant-avatar";
import { day, dkk, monthName, tenantHref, type Ctx } from "./ctx";

/**
 * "Check before emailing": bank payments that might already cover a late tenant. Shown
 * first, because chasing someone who has paid is the mistake that started this (goal 1).
 * Rumli suggests; a person confirms or rules out. Never placed on the amount alone.
 *
 * One list, one line per payment (amount, date, reference, who it might be), so all of them
 * can be scanned at once. The first is open; the others open in place to be decided.
 */
export function CheckPanel(props: { ctx: Ctx; here: string; payments: PaymentCheck[]; invoices: DuplicateCheck[] }) {
  const { ctx, here, payments, invoices } = props;
  if (!payments.length && !invoices.length) return null;
  // Clear suggestions first (one tenant fits best), then the ones Rumli can't split; newest first.
  const sorted = [...payments].sort((a, b) => Number(tied(a)) - Number(tied(b)) || b.payment.booked_at.localeCompare(a.payment.booked_at));
  const n = payments.length + invoices.length;
  return (
    <section id="check" aria-labelledby="check-title" className="scroll-mt-6 rounded-[12px] border border-warn-line bg-warn-panel p-5 text-warn-text sm:p-6">
      <div className="flex gap-3">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warn-ink" aria-hidden />
        <div>
          <h2 id="check-title" className="text-[17px] font-semibold text-ink">
            Check before emailing: {n} {n === 1 ? "payment" : "payments"} Rumli couldn&apos;t place
          </h2>
          <p className="mt-1 max-w-3xl text-sm">
            Their references don&apos;t name an invoice, and each could cover a late tenant. Until one is placed, nobody it might belong to gets a
            reminder.
          </p>
        </div>
      </div>
      <ul className="card mt-5 divide-y divide-line overflow-hidden text-ink">
        {invoices.map((c, i) => (
          <InvoiceRow key={c.invoice.id} c={c} here={here} open={i === 0} />
        ))}
        {sorted.map((c, i) => (
          <PaymentRow key={c.payment.id} c={c} ctx={ctx} here={here} open={!invoices.length && i === 0} />
        ))}
      </ul>
    </section>
  );
}

/** The same list for one tenant's page: every payment open, since there are only one or two. */
export function PaymentList({ checks, ctx, here }: { checks: PaymentCheck[]; ctx: Ctx; here: string }) {
  return (
    <ul className="card divide-y divide-line overflow-hidden text-ink">
      {checks.map((c) => (
        <PaymentRow key={c.payment.id} c={c} ctx={ctx} here={here} open />
      ))}
    </ul>
  );
}

const tied = (c: PaymentCheck) => readCheck(c).kind === "tie";
const firstOf = (n: string) => n.split(" ")[0];

const ONE: Record<Signal, string> = {
  exact_amount: "owes exactly this amount",
  month: "owes the month in the reference",
  free_text: "has paid without an invoice number before",
};
const MANY: Record<Signal, string> = {
  exact_amount: "owe exactly this amount",
  month: "owe the month in the reference",
  free_text: "have paid without an invoice number before",
};
const and = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** Who it might be, in a few words: "Lars or Victor", "Anna, Elena and 2 more". */
function whoLine(cands: Suggestion[]) {
  if (cands.length === 1) return cands[0].tenant.name;
  if (cands.length === 2) return `${firstOf(cands[0].tenant.name)} or ${firstOf(cands[1].tenant.name)}`;
  return `${firstOf(cands[0].tenant.name)}, ${firstOf(cands[1].tenant.name)} and ${cands.length - 2} more`;
}

/** A row that opens in place: the summary line is what's scanned, the body is where it's decided. */
function Row({ open, summary, children }: { open: boolean; summary: React.ReactNode; children: React.ReactNode }) {
  return (
    <li>
      <details open={open} className="group/row">
        <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-ground/60 sm:px-5 [&::-webkit-details-marker]:hidden">
          {summary}
          <ChevronDown className="size-4 shrink-0 text-muted transition-transform group-open/row:rotate-180" aria-hidden />
        </summary>
        <div className="px-4 pb-5 sm:pr-5 sm:pl-[68px]">{children}</div>
      </details>
    </li>
  );
}

/**
 * One unplaced payment. A clear match reads "Looks like Louise Hansen" with one button. A tie
 * says once what the tenants have in common, lists them as a single choice with what tells
 * them apart, and is confirmed once. Not deciding is a valid answer too.
 */
function PaymentRow({ c, ctx, here, open }: { c: PaymentCheck; ctx: Ctx; here: string; open: boolean }) {
  const r = readCheck(c);
  const one = r.kind === "one";
  const lead = r.candidates[0];
  const ref = c.payment.reference.trim();
  const pickId = `pick-${c.payment.id}`;
  const facts = (x: Suggestion) =>
    [
      `${x.openInvoices} open ${x.openInvoices === 1 ? "invoice" : "invoices"}`,
      `${x.daysOverdue} days late`,
      ...x.signals.filter((g) => !r.shared.includes(g) && !one).map((g) => ONE[g]),
    ].join(" · ");

  return (
    <Row
      open={open}
      summary={
        <>
          <UnknownSender size={36} />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="display text-[17px]">{dkk(c.payment.amount)}</span>
              <span className="text-[13px] text-muted">
                {day(c.payment.booked_at, true)} · {ref ? <code className="font-mono text-ink">&ldquo;{ref}&rdquo;</code> : <i>no reference</i>}
              </span>
            </span>
            <span className="block truncate text-[13px] text-muted">
              {one ? "Looks like " : "Could be "}
              <b className="font-semibold text-ink">{whoLine(r.candidates)}</b>
            </span>
          </span>
          <span className="hidden -space-x-2 sm:flex" aria-hidden>
            {r.candidates.slice(0, 4).map((s) => (
              <TenantAvatar key={s.tenant.id} id={s.tenant.id} name={s.tenant.name} size={28} className="rounded-full ring-2 ring-surface" />
            ))}
          </span>
        </>
      }
    >
      <p className="flex gap-2 text-sm text-ai-ink">
        <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          {one
            ? `${firstOf(lead.tenant.name)} ${and(lead.signals.map((g) => ONE[g])) || "is the only late tenant it fits"}. Is it theirs?`
            : `${r.shared.length ? `${r.candidates.length} late tenants ${and(r.shared.map((g) => MANY[g]))}.` : `${r.candidates.length} late tenants fit it equally well.`} Which one sent it?`}
        </span>
      </p>

      {one ? (
        <div className="mt-3 flex items-center gap-3 rounded-[10px] bg-ground/70 px-3 py-2">
          <TenantAvatar id={lead.tenant.id} name={lead.tenant.name} size={32} />
          <span className="min-w-0 flex-1">
            <Link href={tenantHref(ctx, lead.tenant.id)} className="block truncate text-sm font-semibold underline-offset-2 hover:underline">
              {lead.tenant.name}
            </Link>
            <span className="block truncate text-[13px] text-muted">{facts(lead)}</span>
          </span>
        </div>
      ) : (
        /* A tie has one answer: pick a tenant, then confirm once. A button per tenant made every
           row look like the action, and one stray click would place the money. */
        <form id={pickId} action={confirmPayment} className="mt-3">
          <Ret here={here} />
          <input type="hidden" name="paymentId" value={c.payment.id} />
          <fieldset className="grid gap-1 md:grid-cols-2">
            <legend className="sr-only">Who sent {dkk(c.payment.amount)}?</legend>
            {r.candidates.map((s) => (
              <PickRow key={s.tenant.id} s={s} ctx={ctx} facts={facts(s)} />
            ))}
          </fieldset>
        </form>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-[13px] text-muted">
          Not sure? Leave it: {one ? `${firstOf(lead.tenant.name)} won't` : "none of them will"} get a reminder until it&apos;s placed.
        </p>
        <div className="ml-auto flex items-center gap-2">
          <form action={rejectPayment}>
            <Ret here={here} />
            <input type="hidden" name="paymentId" value={c.payment.id} />
            {r.candidates.map((s) => (
              <input key={s.tenant.id} type="hidden" name="tenantId" value={s.tenant.id} />
            ))}
            <button className={buttonVariants({ variant: "ghost", size: "sm" })}>{one ? "Not theirs" : "None of these"}</button>
          </form>
          {one ? (
            <form action={confirmPayment}>
              <Ret here={here} />
              <input type="hidden" name="paymentId" value={c.payment.id} />
              <input type="hidden" name="tenantId" value={lead.tenant.id} />
              <button className={buttonVariants({ variant: "primary", size: "sm" })}>Yes, it&apos;s {firstOf(lead.tenant.name)}&apos;s</button>
            </form>
          ) : (
            <button form={pickId} className={buttonVariants({ variant: "primary", size: "sm" })}>
              Place payment
            </button>
          )}
        </div>
      </div>
    </Row>
  );
}

/**
 * One tenant in a tie: the whole tile picks them; the chosen one is outlined. Their account
 * opens from a small link that only shows on hover or focus (always on touch screens).
 */
function PickRow({ s, ctx, facts }: { s: Suggestion; ctx: Ctx; facts: string }) {
  return (
    <label className="group/pick flex min-h-14 cursor-pointer items-center gap-3 rounded-[10px] border border-line px-3 py-2 transition-colors hover:bg-ground/70 has-[:checked]:border-accent has-[:checked]:bg-ai has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-accent">
      <input type="radio" name="tenantId" value={s.tenant.id} required className="size-4 shrink-0 accent-accent focus:outline-none" />
      <TenantAvatar id={s.tenant.id} name={s.tenant.name} size={32} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{s.tenant.name}</span>
        <span className="block truncate text-[13px] text-muted">{facts}</span>
      </span>
      <Link
        href={tenantHref(ctx, s.tenant.id)}
        aria-label={`Open ${s.tenant.name}'s account`}
        className="shrink-0 rounded-full px-2 py-1 text-[13px] text-muted underline-offset-2 opacity-0 group-hover/pick:opacity-100 hover:text-ink hover:underline focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
      >
        Account
      </Link>
    </label>
  );
}

function InvoiceRow({ c, here, open }: { c: DuplicateCheck; here: string; open: boolean }) {
  return (
    <Row
      open={open}
      summary={
        <>
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-warn text-warn-ink" aria-hidden>
            <FileWarning className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="display text-[17px]">{dkk(c.invoice.amount)}</span>
              <span className="text-[13px] text-muted">{monthName(c.invoice.period)} rent</span>
            </span>
            <span className="block truncate text-[13px] text-muted">
              Two invoices for <b className="font-semibold text-ink">{c.invoice.tenant}</b>
            </span>
          </span>
        </>
      }
    >
      <p className="text-sm">
        {c.invoice.tenant} has two invoices for {monthName(c.invoice.period)}. Is <code className="font-mono">{c.invoice.id}</code> a copy of{" "}
        <code className="font-mono">{c.original.id}</code>?
      </p>
      <form action={reviewInvoice} className="mt-4 flex justify-end gap-2">
        <Ret here={here} />
        <input type="hidden" name="invoiceId" value={c.invoice.id} />
        <button name="verdict" value="valid" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          Real invoice
        </button>
        <button name="verdict" value="duplicate" className={buttonVariants({ variant: "primary", size: "sm" })}>
          A copy, cancel it
        </button>
      </form>
    </Row>
  );
}

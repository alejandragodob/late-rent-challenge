import Link from "next/link";
import { ArrowUpRight, Banknote, CircleCheck, FileWarning, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import type { DuplicateCheck, DuplicateReason } from "@/domain/duplicates";
import type { PaymentCheck } from "@/domain/queue";
import { cn, fmtDate, kr } from "@/lib/utils";
import { resolvePayment, reviewInvoice } from "../actions";
import { href, ret, type Nav } from "./nav";
import { Card, CardFooter, CardHeader } from "./card";
import { TenantAvatar, UnknownSender } from "./tenant-avatar";

const REASON = {
  no_identity: "The reference doesn't say who sent it.",
  ambiguous_name: "The name fits more than one tenant, and they all owe money.",
  no_candidate: "The amount doesn't fit any tenant's rent.",
};

export function PaymentPanel({ check, nav }: { check: PaymentCheck; nav: Nav }) {
  const { payment, reason, suggestions } = check;
  const best = suggestions[0]?.score ?? 0;
  return (
    <div className="mx-auto max-w-3xl px-8 py-8">
      <div className="flex items-center gap-4">
        <UnknownSender size={64} />
        <div>
          <div className="eyebrow flex items-center gap-2">
            <Banknote className="size-3.5" /> Bank transfer · {payment.id}
          </div>
          <h2 className="mt-1 text-3xl tracking-tight">Whose payment is this?</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{REASON[reason]}</p>
        </div>
      </div>

      <Card className="mt-6">
        <div className="flex items-end justify-between gap-6 px-6 py-6">
          <div>
            <div className="text-sm text-muted-foreground">Received {fmtDate(payment.booked_at, true)}</div>
            <Money amount={payment.amount} className="mt-1" />
          </div>
          <div className="min-w-0 border-l border-border pl-6">
            <div className="text-sm text-muted-foreground">Reference typed by the sender</div>
            <div className={cn("mt-1 truncate text-2xl font-light", !payment.reference && "text-muted-foreground")}>
              {payment.reference ? `“${payment.reference}”` : "(empty)"}
            </div>
          </div>
        </div>
      </Card>

      <Card className="mt-4">
        <CardHeader title="Tenants it could belong to" aside={<span className="text-xs text-muted-foreground">Most likely first</span>} />
        <ul className="divide-y divide-border">
          {suggestions.map((s) => {
            const top = s.score === best && best > 0;
            return (
              <li key={s.tenant.id} className="flex items-center justify-between gap-4 px-6 py-4">
                <TenantAvatar id={s.tenant.id} name={s.tenant.name} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span>{s.tenant.name}</span>
                    {top && (
                      <Badge variant="info">
                        <Sparkles /> Best match
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Owes {kr(s.overdue)} · rent {kr(s.tenant.rent)}
                  </div>
                  {s.why.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {s.why.map((w) => (
                        <Badge key={w} variant="outline">
                          {w}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <Link
                    href={href(nav, { payment: undefined, tenant: s.tenant.id })}
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    History <ArrowUpRight className="size-3" />
                  </Link>
                  <form action={resolvePayment}>
                    <input type="hidden" name="ret" value={ret({ ...nav, payment: undefined })} />
                    <input type="hidden" name="paymentId" value={payment.id} />
                    <input type="hidden" name="tenantId" value={s.tenant.id} />
                    <Button size="sm" variant={top ? "default" : "outline"}>
                      It&apos;s theirs
                    </Button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
        <CardFooter>
          <form action={resolvePayment} className="flex w-full items-center justify-between gap-4">
            <input type="hidden" name="ret" value={ret({ ...nav, payment: undefined })} />
            <input type="hidden" name="paymentId" value={payment.id} />
            <input type="hidden" name="tenantId" value="" />
            <span>Not rent at all? Then it stops blocking these tenants.</span>
            <Button size="sm" variant="ghost">
              Not rent
            </Button>
          </form>
        </CardFooter>
      </Card>
    </div>
  );
}

/** Rumli's evidence, in words. */
function reasonText(r: DuplicateReason, c: DuplicateCheck): string {
  const first = c.invoice.tenant.split(" ")[0];
  return {
    different_amount: `It's for ${kr(c.invoice.amount)}, not ${kr(c.original.amount)} like ${c.original.id}, so it's a separate charge.`,
    paid_separately: `${first} paid it by its own invoice number, so it's a charge they recognised.`,
    same_amount: `Same amount as ${c.original.id}: ${kr(c.invoice.amount)}.`,
    same_issue_date: `Issued the same day as ${c.original.id} (${fmtDate(c.invoice.issued_at, true)}), for the same month.`,
    issued_apart: `Issued on a different day (${fmtDate(c.invoice.issued_at)} vs ${fmtDate(c.original.issued_at)}), so it could be a correction or an extra charge.`,
    matches_rent: `It's ${first}'s usual monthly rent, and rent is billed once a month.`,
    original_paid: `${first} paid ${c.original.id} by its invoice number, and paid nothing towards this one.`,
  }[r];
}

export function InvoicePanel({ check, nav }: { check: DuplicateCheck; nav: Nav }) {
  const { invoice, original, verdict, reasons, decidedBy } = check;
  const first = invoice.tenant.split(" ")[0];
  const settled = verdict !== "unsure";
  const headline = {
    duplicate: `${invoice.id} is a duplicate. ${first} won't be chased for it.`,
    real: `${invoice.id} is a real invoice, so it counts as debt.`,
    unsure: `${invoice.tenant} got two invoices for ${invoice.period}`,
  }[verdict];
  const who = decidedBy === "rumli" ? "Decided automatically by Rumli" : "Decided by the team";

  return (
    <div className="mx-auto max-w-3xl px-8 py-8">
      <div className="flex items-center gap-4">
        <TenantAvatar id={invoice.tenant_id} name={invoice.tenant} size={64} />
        <div>
          <div className="eyebrow flex items-center gap-2">
            <FileWarning className="size-3.5" /> Billing check · {invoice.tenant} · {invoice.period}
          </div>
          <h2 className="mt-1 text-3xl tracking-tight">{headline}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {settled
              ? `${who}. Nothing for anyone to do.`
              : `The evidence doesn't settle it, so we don't count ${invoice.id} as debt until someone confirms.`}
          </p>
        </div>
      </div>

      <Card className="mt-6">
        <CardHeader title={`Rent ${invoice.period}`} aside={<span className="text-xs text-muted-foreground">{invoice.tenant}</span>} />
        <ul className="divide-y divide-border">
          {[original, invoice].map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-4 px-6 py-4">
              <div>
                <div className={cn(i.id === invoice.id && verdict === "duplicate" && "text-muted-foreground line-through")}>{i.id}</div>
                <div className="text-xs text-muted-foreground">
                  Issued {fmtDate(i.issued_at)} · due {fmtDate(i.due_at)}
                </div>
              </div>
              <div className="flex items-center gap-4">
                <span className="tabular-nums">{kr(i.amount)}</span>
                {i.id === original.id ? (
                  <Badge variant="ok">Kept</Badge>
                ) : verdict === "duplicate" ? (
                  <Badge variant="default">Cancelled, duplicate</Badge>
                ) : verdict === "real" ? (
                  <Badge variant="ok">Kept, real invoice</Badge>
                ) : (
                  <Badge variant="warn">Needs a person</Badge>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="mt-4">
        <CardHeader
          icon={<Sparkles className="!text-mint" />}
          title={settled ? "Why Rumli decided this" : "What Rumli can tell"}
          aside={<Badge variant={settled ? "ok" : "warn"}>{settled ? who.replace("Decided ", "").replace(/^\w/, (m) => m.toUpperCase()) : "Unclear"}</Badge>}
        />
        <ul className="space-y-2 px-6 py-4 text-sm">
          {reasons.map((r) => (
            <li key={r} className="flex gap-2.5">
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-mint" />
              <span>{reasonText(r, check)}</span>
            </li>
          ))}
        </ul>
        <CardFooter>
          <form action={reviewInvoice} className="flex w-full items-center justify-between gap-4">
            <input type="hidden" name="ret" value={ret(nav)} />
            <input type="hidden" name="invoiceId" value={invoice.id} />
            <span>
              {verdict === "duplicate"
                ? "Wrong? Make it count as debt again."
                : verdict === "real"
                  ? "Wrong? Cancel it as a duplicate."
                  : "Which one is it?"}
            </span>
            <span className="flex gap-2">
              {verdict !== "real" && (
                <Button size="sm" name="verdict" value="valid" variant={settled ? "ghost" : "outline"}>
                  It&apos;s a real invoice
                </Button>
              )}
              {verdict !== "duplicate" && (
                <Button size="sm" name="verdict" value="duplicate" variant={settled ? "ghost" : "default"}>
                  It&apos;s a duplicate
                </Button>
              )}
            </span>
          </form>
        </CardFooter>
      </Card>
    </div>
  );
}

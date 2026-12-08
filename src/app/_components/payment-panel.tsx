import Link from "next/link";
import { ArrowUpRight, Banknote, FileWarning, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import type { Invoice } from "@/domain/types";
import type { PaymentCheck } from "@/domain/queue";
import { cn, fmtDate, kr } from "@/lib/utils";
import { resolvePayment, reviewInvoice } from "../actions";
import { href, ret, type Nav } from "./nav";
import { Card, CardFooter, CardHeader } from "./card";

const REASON = {
  no_identity: "The reference doesn't say who sent it.",
  ambiguous_name: "The name fits more than one tenant, and they all owe money.",
  no_candidate: "The amount doesn't fit any tenant's rent.",
};

export function PaymentPanel({ check, nav, user }: { check: PaymentCheck; nav: Nav; user: string | null }) {
  const { payment, reason, suggestions } = check;
  const best = suggestions[0]?.score ?? 0;
  return (
    <div className="mx-auto max-w-3xl px-8 py-8">
      <div className="eyebrow flex items-center gap-2">
        <Banknote className="size-3.5" /> Bank transfer · {payment.id}
      </div>
      <h2 className="mt-2 text-3xl tracking-tight">Whose payment is this?</h2>
      <p className="mt-1 text-sm text-muted-foreground">{REASON[reason]}</p>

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
                <div className="min-w-0">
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
                    href={href(nav, { section: "hold", payment: undefined, tenant: s.tenant.id })}
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    History <ArrowUpRight className="size-3" />
                  </Link>
                  <form action={resolvePayment}>
                    <input type="hidden" name="ret" value={ret({ ...nav, payment: undefined })} />
                    <input type="hidden" name="paymentId" value={payment.id} />
                    <input type="hidden" name="tenantId" value={s.tenant.id} />
                    <Button size="sm" variant={top ? "default" : "outline"} disabled={!user}>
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
            <Button size="sm" variant="ghost" disabled={!user}>
              Not rent
            </Button>
          </form>
        </CardFooter>
      </Card>
      {!user && <p className="mt-4 text-xs text-muted-foreground">Pick who you are in the sidebar to decide.</p>}
    </div>
  );
}

export function InvoicePanel(props: { item: { invoice: Invoice; duplicateOf: Invoice }; nav: Nav; user: string | null }) {
  const { invoice, duplicateOf } = props.item;
  return (
    <div className="mx-auto max-w-3xl px-8 py-8">
      <div className="eyebrow flex items-center gap-2">
        <FileWarning className="size-3.5" /> Possible billing error
      </div>
      <h2 className="mt-2 text-3xl tracking-tight">
        {invoice.tenant} got two invoices for {invoice.period}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        We don&apos;t count {invoice.id} as debt until someone confirms it&apos;s real, so a billing mistake never turns
        into a reminder.
      </p>

      <Card className="mt-6">
        <CardHeader title={`Rent ${invoice.period}`} aside={<span className="text-xs text-muted-foreground">{invoice.tenant}</span>} />
        <ul className="divide-y divide-border">
          {[duplicateOf, invoice].map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-4 px-6 py-4">
              <div>
                <div>{i.id}</div>
                <div className="text-xs text-muted-foreground">
                  Issued {fmtDate(i.issued_at)} · due {fmtDate(i.due_at)}
                </div>
              </div>
              <div className="flex items-center gap-4">
                <span className="tabular-nums">{kr(i.amount)}</span>
                {i.id === duplicateOf.id ? <Badge variant="ok">Paid, kept</Badge> : <Badge variant="warn">Suspected duplicate</Badge>}
              </div>
            </li>
          ))}
        </ul>
        <CardFooter>
          <form action={reviewInvoice} className="flex w-full items-center justify-between gap-4">
            <input type="hidden" name="ret" value={ret({ ...props.nav, invoice: undefined })} />
            <input type="hidden" name="invoiceId" value={invoice.id} />
            <span>{props.user ? "Which one is it?" : "Pick who you are in the sidebar to decide."}</span>
            <span className="flex gap-2">
              <Button size="sm" name="verdict" value="valid" variant="outline" disabled={!props.user}>
                It&apos;s a real invoice
              </Button>
              <Button size="sm" name="verdict" value="duplicate" disabled={!props.user}>
                It&apos;s a duplicate
              </Button>
            </span>
          </form>
        </CardFooter>
      </Card>
    </div>
  );
}

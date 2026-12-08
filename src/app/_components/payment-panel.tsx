import Link from "next/link";
import { ArrowUpRight, Banknote, FileWarning, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Invoice } from "@/domain/types";
import type { PaymentCheck } from "@/domain/queue";
import { fmtDate, kr } from "@/lib/utils";
import { resolvePayment, reviewInvoice } from "../actions";
import { href, ret, type Nav } from "./nav";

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
      <div className="flex items-start justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Banknote className="size-4" /> Bank transfer · {payment.id}
          </div>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight">Whose payment is this?</h2>
          <p className="mt-1 text-sm text-muted-foreground">{REASON[reason]}</p>
        </div>
        <div className="text-right">
          <div className="text-3xl font-semibold tabular-nums tracking-tight">{kr(payment.amount)}</div>
          <div className="text-sm text-muted-foreground">{fmtDate(payment.booked_at, true)}</div>
        </div>
      </div>

      <div className="mt-6 rounded-xl border border-border bg-background p-4">
        <div className="text-xs text-muted-foreground">Reference typed by the sender</div>
        <code className="mt-1 block text-lg">{payment.reference || "(empty)"}</code>
      </div>

      <h3 className="mt-8 mb-3 text-sm font-medium">Tenants it could belong to, most likely first</h3>
      <ul className="space-y-2">
        {suggestions.map((s) => (
          <li
            key={s.tenant.id}
            className="flex items-center justify-between gap-4 rounded-xl border border-border bg-background px-4 py-3"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-medium">{s.tenant.name}</span>
                {s.score === best && best > 0 && (
                  <Badge variant="info">
                    <Sparkles /> Best match
                  </Badge>
                )}
              </div>
              <div className="text-xs text-muted-foreground">
                Owes {kr(s.overdue)} · rent {kr(s.tenant.rent)}
              </div>
              {s.why.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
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
                <Button size="sm" variant={s.score === best && best > 0 ? "default" : "outline"} disabled={!user}>
                  It&apos;s theirs
                </Button>
              </form>
            </div>
          </li>
        ))}
      </ul>

      <form action={resolvePayment} className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
        <input type="hidden" name="ret" value={ret({ ...nav, payment: undefined })} />
        <input type="hidden" name="paymentId" value={payment.id} />
        <input type="hidden" name="tenantId" value="" />
        <span>Not rent at all? It stops blocking these tenants.</span>
        <Button size="sm" variant="ghost" disabled={!user}>
          Not rent
        </Button>
      </form>
      {!user && <p className="mt-4 text-xs text-muted-foreground">Pick who you are in the sidebar to decide.</p>}
    </div>
  );
}

export function InvoicePanel(props: { item: { invoice: Invoice; duplicateOf: Invoice }; nav: Nav; user: string | null }) {
  const { invoice, duplicateOf } = props.item;
  return (
    <div className="mx-auto max-w-3xl px-8 py-8">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <FileWarning className="size-4" /> Possible billing error
      </div>
      <h2 className="mt-1 text-2xl font-semibold tracking-tight">
        {invoice.tenant} got two invoices for {invoice.period}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        We don&apos;t count {invoice.id} as debt until someone confirms it&apos;s real, so a billing mistake never turns
        into a reminder.
      </p>
      <div className="mt-6 grid grid-cols-2 gap-3">
        {[duplicateOf, invoice].map((i) => (
          <div key={i.id} className="rounded-xl border border-border bg-background p-4 text-sm">
            <div className="font-medium">{i.id}</div>
            <div className="text-muted-foreground">
              {kr(i.amount)} · issued {fmtDate(i.issued_at)} · due {fmtDate(i.due_at)}
            </div>
            <div className="mt-2">
              {i.id === duplicateOf.id ? <Badge variant="ok">Paid, kept</Badge> : <Badge variant="warn">Suspected duplicate</Badge>}
            </div>
          </div>
        ))}
      </div>
      <form action={reviewInvoice} className="mt-6 flex gap-2">
        <input type="hidden" name="ret" value={ret({ ...props.nav, invoice: undefined })} />
        <input type="hidden" name="invoiceId" value={invoice.id} />
        <Button name="verdict" value="duplicate" disabled={!props.user}>
          It&apos;s a duplicate
        </Button>
        <Button name="verdict" value="valid" variant="outline" disabled={!props.user}>
          It&apos;s a real invoice
        </Button>
      </form>
    </div>
  );
}

import Link from "next/link";
import { ArrowUpRight, Banknote, CircleCheck, CreditCard, FileText, FileX, Mail, MapPin, PauseCircle, ShieldCheck, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { TenantAvatar } from "./tenant-avatar";
import { Money } from "@/components/ui/money";
import { Textarea } from "@/components/ui/textarea";
import type { ChaseRow } from "@/domain/queue";
import { DEFAULT_RULES } from "@/domain/queue";
import type { TenantDetail, TimelineEvent } from "@/domain/tenant";
import { shouldEscalate, type HoldAdvice, type PaymentRead } from "@/domain/advice";
import { cn, fmtDate, kr } from "@/lib/utils";
import { logContact, resolvePayment } from "../actions";
import { href, ret, type Nav } from "./nav";
import { Card, CardFooter, CardHeader } from "./card";
import { SendButton } from "./send-button";
import { SameTenant } from "./presence";

export function TenantPanel(props: {
  detail: TenantDetail;
  row?: ChaseRow;
  /** Where the tenant actually is in the queue, whatever list it was opened from. */
  waiting: boolean;
  nav: Nav;
  /** Who is signed in. */
  me: string;
  /** Who looks after this tenant. */
  owner: string | null;
  /** Rumli's read of the payments, when the tenant is on hold. */
  advice: HoldAdvice | null;
  asOf: string;
}) {
  const { detail, row, waiting, nav, me, owner, advice, asOf } = props;
  const l = detail.ledger;
  const you = (name: string) => (name === me ? "You" : name);
  const stage = l.status === "ok" ? "paid" : l.status === "needs_check" ? "hold" : !row ? "grace" : waiting ? "waiting" : "chase";

  return (
    <div className="mx-auto max-w-3xl px-8 py-8">
      {/* Header */}
      <div className="flex items-center gap-4">
        <TenantAvatar id={l.tenant.id} name={l.tenant.name} size={64} />
        <div className="min-w-0">
          <div className="eyebrow flex items-center gap-1.5">
            <MapPin className="size-3.5" /> {l.tenant.address}
          </div>
          <div className="mt-1 flex items-center gap-3">
            <h2 className="truncate text-3xl tracking-tight">{l.tenant.name}</h2>
            <StageBadge stage={stage} />
          </div>
        </div>
      </div>

      {/* What's owed + the year at a glance */}
      <Card className="mt-6">
        <div className="grid grid-cols-[1fr_auto] gap-6 px-6 pt-6 pb-5">
          <div>
            <div className="text-sm text-muted-foreground">Owed now</div>
            <Money amount={l.overdue} className="mt-1" />
            <div className="mt-1 text-sm text-muted-foreground">
              {l.overdue > 0 ? (
                <>
                  {l.open.length} {l.open.length === 1 ? "month" : "months"} · {l.daysOverdue} days late
                  {l.partlyPaid && " · partly paid"}
                </>
              ) : (
                "Nothing owed"
              )}
            </div>
          </div>
          <div className="border-l border-border pl-6">
            <div className="text-sm text-muted-foreground">Paid late</div>
            <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-4xl font-light tracking-tight">{l.history.late}</span>
              <span className="text-lg font-light text-muted-foreground">of {l.history.of}</span>
            </div>
            <div className="mt-1 text-sm text-muted-foreground">Rent {kr(l.tenant.rent)}</div>
          </div>
        </div>
        <div className="border-t border-border px-6 pt-4 pb-5">
          <MonthStrip detail={detail} asOf={asOf} />
        </div>
      </Card>

      {/* The one thing to do now (and whether a colleague is on it this minute) */}
      <div className="mt-4 space-y-4">
        <SameTenant tenantId={l.tenant.id} first={l.tenant.name.split(" ")[0]} />
        {stage === "hold" && advice && <HoldCard detail={detail} advice={advice} nav={nav} me={me} />}
        {stage === "chase" && <ChaseCard detail={detail} row={row!} nav={nav} me={me} owner={owner} />}
        {stage === "waiting" && row && (
          <Callout
            icon={Mail}
            lead={<Avatar name={row.contacts[0].by} size={22} />}
            tone="info"
            title={`${you(row.contacts[0].by)} wrote on ${fmtDate(row.contacts[0].on)}`}
          >
            Nothing to do. Back on {fmtDate(row.nextOn!)} if still unpaid.
          </Callout>
        )}
        {stage === "grace" && (
          <Callout icon={ShieldCheck} tone="info" title={`${l.daysOverdue} days late`}>
            Transfers can take a few days. Back on day {DEFAULT_RULES.graceDays + 1} if still unpaid.
          </Callout>
        )}
        {stage === "paid" && <Callout icon={CircleCheck} tone="ok" title="Paid up" />}
      </div>

      <OwnerView stage={stage} address={l.tenant.address} overdue={l.overdue} />

      <MessageThread detail={detail} me={me} />

      {/* History */}
      <Card className="mt-4">
        <CardHeader title="History" aside={<span className="text-xs text-muted-foreground">Latest first</span>} />
        <ul className="divide-y divide-border">
          {/* The latest 14 events, plus any billing correction however old: it explains the balance. */}
          {detail.timeline.filter((e, i) => i < 14 || e.kind === "billing").map((e, i) => (
            <TimelineItem key={i} e={e} me={me} />
          ))}
        </ul>
      </Card>
    </div>
  );
}

/**
 * The same tenant as the property owner sees it in their Rumli overview (the
 * "Your properties" page). What Sarah and Jonas do here is what the owner reads there.
 */
function OwnerView({ stage, address, overdue }: { stage: string; address: string; overdue: number }) {
  const view: Record<string, { pill: string; tone: "warn" | "ok" | "info"; title: string; text: string }> = {
    chase: { pill: "Following up", tone: "warn", title: `${kr(overdue)} outstanding`, text: "We're following up on the remaining payment." },
    waiting: { pill: "Following up", tone: "warn", title: `${kr(overdue)} outstanding`, text: "We've reminded the tenant and are waiting for the payment." },
    hold: { pill: "Checking", tone: "info", title: "A payment is being checked", text: "Money came in without a clear reference. We're checking it's this tenant's." },
    grace: { pill: "Pending", tone: "warn", title: "Payment on its way", text: "A few days past the due date. Bank transfers can take a few days." },
    paid: { pill: "✓ Paid", tone: "ok", title: "Rent paid", text: "Nothing outstanding." },
  };
  const v = view[stage];
  return (
    <section className="mt-4 rounded-2xl bg-muted/60 p-4">
      <div className="eyebrow mb-3 px-1">What the owner sees in their Rumli overview</div>
      <div className={cn("rounded-xl border border-border bg-background px-5 py-4", v.tone === "warn" && "bg-sand-soft/20")}>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <CreditCard className="size-4" /> Rent · {address}
          </span>
          <Badge variant={v.tone}>{v.pill}</Badge>
        </div>
        <div className="mt-2 text-lg">{v.title}</div>
        <div className="text-sm text-muted-foreground">{v.text}</div>
      </div>
    </section>
  );
}

function StageBadge({ stage }: { stage: string }) {
  const map: Record<string, [string, Parameters<typeof Badge>[0]["variant"]]> = {
    chase: ["Late", "late"],
    hold: ["On hold", "warn"],
    waiting: ["Waiting", "info"],
    grace: ["Grace period", "default"],
    paid: ["✓ Paid", "ok"],
  };
  const [label, variant] = map[stage];
  return <Badge variant={variant}>{label}</Badge>;
}

function Callout(props: {
  icon: typeof Mail;
  /** Shown instead of the icon, e.g. the picture of who wrote. */
  lead?: React.ReactNode;
  tone: "info" | "ok" | "warn";
  title: string;
  children?: React.ReactNode;
}) {
  const Icon = props.icon;
  const tones = {
    info: "border-sky-soft bg-sky-soft/35 [&_svg]:text-sky",
    ok: "border-mint-soft bg-mint-soft/35 [&_svg]:text-mint",
    warn: "border-sand-soft bg-sand-soft/35 [&_svg]:text-sand",
  };
  return (
    <div className={cn("rounded-2xl border px-6 py-4", tones[props.tone])}>
      <div className="flex items-center gap-2.5">
        {props.lead ?? <Icon className="size-4" />} {props.title}
      </div>
      {props.children && <div className="mt-1 text-sm text-muted-foreground">{props.children}</div>}
    </div>
  );
}

const WHY: Record<string, string> = {
  "owes exactly this amount": "exact amount they owe",
  "has paid without invoice number before": "has paid like this before",
};
const why = (w: string) => WHY[w] ?? (w.startsWith("owes ") ? `owes ${w.slice(5)}` : w);

/**
 * Money came in that might be theirs. Rumli says what it thinks first, in one line;
 * the person confirms once, or asks the tenant when the bank data can't tell.
 */
function HoldCard({ detail, advice, nav, me }: { detail: TenantDetail; advice: HoldAdvice; nav: Nav; me: string }) {
  const l = detail.ledger;
  const first = l.tenant.name.split(" ")[0];
  const { likely, reads, rivals, betterFit } = advice;
  const names = (ts: { name: string }[]) => ts.map((t) => t.name).join(" or ");
  const amounts = [...new Set(reads.map((r) => kr(r.payment.amount)))].join(" / ");
  const others = likely ? reads.filter((r) => r !== likely) : reads;
  // Reasons every payment shares say nothing about which one it is: only show what sets one apart.
  const common = new Set(reads.length > 1 ? reads[0].why.filter((w) => reads.every((r) => r.why.includes(w))) : []);

  return (
    <Card>
      <CardHeader icon={<PauseCircle className="!text-sand" />} title={`Check before you write to ${first}`} />

      {/* Rumli's read, in one sentence */}
      <div className="flex gap-3 px-6 pt-5">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-mint" />
        <p className="text-sm">
          {likely ? (
            <>
              This payment is most likely {first}&apos;s.{" "}
              <span className="text-muted-foreground">Nobody else fits it as well.</span>
            </>
          ) : betterFit.length > 0 ? (
            <>
              Probably not {first}&apos;s.{" "}
              <span className="text-muted-foreground">
                {reads.length === 1 ? "The payment fits" : "These payments fit"} {names(betterFit.slice(0, 2))}
                {betterFit.length > 2 ? ` and ${betterFit.length - 2} more` : ""} better.
              </span>
            </>
          ) : rivals.length > 0 && rivals.length <= 2 ? (
            <>
              {reads.length === 1 ? "This payment" : `These ${reads.length} payments of ${amounts}`} could be {first}&apos;s or{" "}
              {names(rivals)}&apos;s.{" "}
              <span className="text-muted-foreground">The bank data can&apos;t tell them apart. Ask {first}.</span>
            </>
          ) : (
            <>
              {reads.length === 1 ? "This payment" : `${reads.length} payments`} of {amounts} came in with no name.{" "}
              <span className="text-muted-foreground">
                {rivals.length > 0 ? `${rivals.length + 1} tenants pay that much, so the` : "The"} bank data can&apos;t tell. Ask {first}.
              </span>
            </>
          )}
        </p>
      </div>

      {likely ? (
        <form action={resolvePayment}>
          <input type="hidden" name="ret" value={ret(nav)} />
          <input type="hidden" name="tenantId" value={l.tenant.id} />
          <ul className="px-3 pt-3 pb-1">
            <PaymentOption read={likely} checked nav={nav} common={common} />
          </ul>
          {others.length > 0 && (
            <details className="px-3">
              <summary className="cursor-pointer list-none px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground">
                {others.length} other payment{others.length === 1 ? "" : "s"} could be {first}&apos;s too
              </summary>
              <ul className="pb-1">
                {others.map((r) => (
                  <PaymentOption key={r.payment.id} read={r} checked={false} nav={nav} common={common} />
                ))}
              </ul>
            </details>
          )}
          <div className="flex justify-end px-6 pt-2 pb-4">
            <Button>It&apos;s {first}&apos;s</Button>
          </div>
        </form>
      ) : (
        <>
          {betterFit.length > 0 ? (
            <div className="flex justify-end px-6 pt-4 pb-4">
              <Link
                href={href(nav, { tenant: undefined, payment: reads[0].payment.id })}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-sm text-background hover:bg-foreground/90"
              >
                Place the payment <ArrowUpRight className="size-4" />
              </Link>
            </div>
          ) : (
            <AskTenant detail={detail} reads={reads} nav={nav} me={me} />
          )}
          <details className="border-t border-border">
            <summary className="cursor-pointer list-none px-6 py-3.5 text-sm text-muted-foreground hover:text-foreground">
              Already know which is {first}&apos;s?
            </summary>
            <form action={resolvePayment}>
              <input type="hidden" name="ret" value={ret(nav)} />
              <input type="hidden" name="tenantId" value={l.tenant.id} />
              <ul className="px-3">
                {reads.map((r) => (
                  <PaymentOption key={r.payment.id} read={r} checked={reads.length === 1} nav={nav} common={common} />
                ))}
              </ul>
              <div className="flex justify-end px-6 pt-2 pb-4">
                <Button size="sm" variant="outline">It&apos;s {first}&apos;s</Button>
              </div>
            </form>
          </details>
        </>
      )}
    </Card>
  );
}

function PaymentOption(props: { read: PaymentRead; checked: boolean; nav: Nav; common: Set<string> }) {
  const { read: r, checked, nav, common } = props;
  const telling = r.why.filter((w) => !common.has(w));
  return (
    <li>
      <label className="group flex cursor-pointer items-center gap-3.5 rounded-xl px-3 py-2.5 hover:bg-raised/60 has-[:checked]:bg-raised">
        <input type="radio" name="paymentId" value={r.payment.id} required defaultChecked={checked} className="peer sr-only" />
        <span className="grid size-4 shrink-0 place-items-center rounded-full border border-muted-foreground/60 peer-checked:border-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-foreground/40 after:size-2 after:rounded-full after:bg-foreground after:opacity-0 peer-checked:after:opacity-100" />
        <span className="min-w-0 flex-1">
          <span className="block truncate">
            <span className="tabular-nums">{kr(r.payment.amount)}</span>
            <span className="text-muted-foreground"> · {fmtDate(r.payment.booked_at)} · </span>“{r.payment.reference || "no reference"}”
          </span>
          {telling.length > 0 && (
            <span className="mt-1 flex flex-wrap gap-1">
              {telling.map((w) => (
                <span key={w} className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                  {why(w)}
                </span>
              ))}
            </span>
          )}
        </span>
        <Link
          href={href(nav, { tenant: undefined, payment: r.payment.id })}
          title="See everyone it could be from"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100"
        >
          Compare <ArrowUpRight className="size-3" />
        </Link>
      </label>
    </li>
  );
}

/** When the bank can't tell, the quickest way to know is to ask. The question is written already. */
function AskTenant({ detail, reads, nav, me }: { detail: TenantDetail; reads: PaymentRead[]; nav: Nav; me: string }) {
  const first = detail.ledger.tenant.name.split(" ")[0];
  const list = [...reads]
    .sort((a, b) => a.payment.booked_at.localeCompare(b.payment.booked_at))
    .map((r) => `- ${kr(r.payment.amount)} on ${fmtDate(r.payment.booked_at)}`)
    .join("\n");
  const text = `Hi ${first},\n\nWe received ${reads.length === 1 ? "this payment" : "these payments"} without a name on the transfer:\n${list}\n\nWas ${reads.length === 1 ? "it" : "any of them"} from you? Just reply with the date${reads.length === 1 ? "" : "s"} and we'll add ${reads.length === 1 ? "it" : "them"} to your account.\n\nKind regards,\nRumli`;
  return (
    <div className="pt-4">
      <form action={logContact} className="px-6 pb-5">
        <input type="hidden" name="ret" value={ret(nav)} />
        <input type="hidden" name="asOf" value={nav.asOf ?? ""} />
        <input type="hidden" name="tenantId" value={detail.ledger.tenant.id} />
        <Textarea name="note" defaultValue={text} rows={11} className="leading-relaxed" aria-label={`Message to ${first}`} />
        <div className="mt-3 flex justify-end">
          <SendButton me={me} to={tenantEmail(detail.ledger.tenant.name)} subject="A payment without a name" />
        </div>
      </form>
    </div>
  );
}

function ChaseCard(props: { detail: TenantDetail; row: ChaseRow; nav: Nav; me: string; owner: string | null }) {
  const { detail, row, nav, me, owner } = props;
  const l = detail.ledger;
  const first = l.tenant.name.split(" ")[0];
  const followUp = row.contacts.length > 0;
  const last = row.contacts[0];
  const someoneElse = owner && owner !== me ? owner : null;
  return (
    <Card>
      <form action={logContact}>
        <input type="hidden" name="ret" value={ret(nav)} />
        <input type="hidden" name="asOf" value={nav.asOf ?? ""} />
        <input type="hidden" name="tenantId" value={l.tenant.id} />
        <CardHeader
          icon={<Mail />}
          title={followUp ? `Follow up with ${first}` : `Send ${first} a reminder`}
          aside={
            <span className="text-xs text-muted-foreground">
              {followUp
                ? `${last.by === me ? "You" : last.by} wrote ${fmtDate(last.on)}`
                : `Owes since ${fmtDate(l.oldestDueAt!)}`}
            </span>
          }
        />
        {shouldEscalate(l) && (
          <div className="flex gap-3 border-b border-border bg-coral-soft/30 px-6 py-3 text-sm">
            <Sparkles className="mt-0.5 size-4 shrink-0 text-coral" />
            <span>
              {l.open.length} months unpaid. A reminder alone may not be enough.{" "}
              <span className="text-muted-foreground">Consider calling {first} or sending a formal demand.</span>
            </span>
          </div>
        )}
        <div className="px-6 py-4">
          <Textarea
            name="note"
            defaultValue={reminderText(detail, row)}
            className="leading-relaxed"
            rows={9}
            aria-label={`Message to ${first}`}
          />
        </div>
        <CardFooter>
          <span className="flex-1 text-xs">
            {someoneElse
              ? `${someoneElse} looks after ${first}.`
              : `Opens a Gmail draft to ${tenantEmail(l.tenant.name)}. The team sees it once you confirm it's sent.`}
          </span>
          <SendButton
            me={me}
            to={tenantEmail(l.tenant.name)}
            subject={followUp ? "Your rent is still unpaid" : "Your rent hasn't arrived yet"}
            variant={someoneElse ? "outline" : "default"}
            label={someoneElse ? "Send anyway" : "Send message"}
          />
        </CardFooter>
      </form>
    </Card>
  );
}

/** Demo address: the challenge data has no e-mails. example.com is reserved, so nothing reaches a real person. */
function tenantEmail(name: string): string {
  const ascii = name
    .toLowerCase()
    .replace(/æ/g, "ae").replace(/ø/g, "o").replace(/å/g, "aa")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return `${ascii.split(/\s+/).join(".")}@example.com`;
}

/** Months as words: "July, August and September". */
function monthList(periods: string[]): string {
  const names = periods.map((p) => new Date(`${p}-01`).toLocaleDateString("en-GB", { month: "long" }));
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** A ready-to-send reminder with the tenant's real numbers. The person can edit it before logging. */
function reminderText(detail: TenantDetail, row: ChaseRow): string {
  const l = detail.ledger;
  const first = l.tenant.name.split(" ")[0];
  const months = monthList(l.open.map((o) => o.invoice.period));
  const last = row.contacts[0];
  const body = last
    ? `Following up on our message from ${fmtDate(last.on)}: we still haven't received your rent for ${months} (${kr(l.overdue)} in total).\n\nCould you let us know when you expect to pay? If something has come up, just reply and we'll find a solution together.`
    : `We haven't received your rent for ${months} yet (${kr(l.overdue)} in total).\n\nIf you've already paid, reply with the date and we'll match it on our side. If not, please transfer the amount as soon as you can, with your invoice number as the reference.`;
  return `Hi ${first},\n\n${body}\n\nKind regards,\nRumli`;
}

/** Every message sent to this tenant: who sent it, when, and what it said. Oldest first, like a chat. */
function MessageThread({ detail, me }: { detail: TenantDetail; me: string }) {
  const messages = detail.timeline.filter((e) => e.kind === "contact").reverse();
  if (!messages.length) return null;
  const first = detail.ledger.tenant.name.split(" ")[0];
  return (
    <Card className="mt-4">
      <CardHeader
        icon={<Mail />}
        title={`Messages to ${first}`}
        aside={<span className="text-xs text-muted-foreground">{messages.length} sent</span>}
      />
      <ul className="space-y-4 px-6 py-5">
        {messages.map((m, i) => (
          <li key={i} className="flex gap-3">
            <Avatar name={m.by} size={32} />
            <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md bg-raised px-4 py-3">
              <div className="flex items-baseline justify-between gap-4 text-xs text-muted-foreground">
                <span>
                  <span className="text-foreground">{m.by === me ? "You" : m.by}</span> · Rumli
                </span>
                <span>{fmtDate(m.date, true)}</span>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-line">
                {m.note || <span className="text-muted-foreground">No message text was saved with this one.</span>}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function MonthStrip({ detail }: { detail: TenantDetail; asOf: string }) {
  const months = detail.ledger.months.slice(-12);
  return (
    <div>
      <div className="grid grid-cols-12 gap-1">
        {months.map((m) => {
          const tone = !m.settledOn ? "bg-coral" : m.onTime ? "bg-mint" : "bg-sand";
          const label = !m.settledOn
            ? "not paid"
            : m.onTime
              ? `on time (${fmtDate(m.settledOn)})`
              : `late, paid ${fmtDate(m.settledOn)}`;
          return (
            <div key={m.invoice.id} title={`${m.invoice.period}: ${label}`} className="flex flex-col items-center gap-1.5">
              <div className={cn("h-2 w-full rounded-full", tone)} />
              <span className="text-[10px] text-muted-foreground">
                {new Date(m.invoice.due_at).toLocaleDateString("en-GB", { month: "short" })}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex gap-5 text-xs text-muted-foreground">
        <Legend className="bg-mint" label="On time" />
        <Legend className="bg-sand" label="Paid late" />
        <Legend className="bg-coral" label="Not paid" />
      </div>
    </div>
  );
}

const Legend = ({ className, label }: { className: string; label: string }) => (
  <span className="flex items-center gap-1.5">
    <span className={cn("size-2 rounded-full", className)} /> {label}
  </span>
);

function TimelineItem({ e, me }: { e: TimelineEvent; me: string }) {
  const Icon = { invoice: FileText, payment: Banknote, contact: Mail, billing: FileX }[e.kind];
  const iconTone = { invoice: "text-muted-foreground", payment: "text-mint", contact: "text-sky", billing: "text-muted-foreground" }[e.kind];
  const how = { invoice_ref: "matched by invoice number", name: "matched by name", name_balance: "matched by name + balance", manual: "confirmed by a person" };

  return (
    <li className="flex items-center gap-3 px-6 py-3 text-sm">
      {e.kind === "contact" ? <Avatar name={e.by} size={20} className="-mx-0.5" /> : <Icon className={cn("size-4 shrink-0", iconTone)} />}
      <span className="min-w-0 flex-1">
        <span className="block truncate">
          {e.kind === "invoice" && <>Invoice {e.period} due</>}
          {e.kind === "payment" && <>Paid</>}
          {e.kind === "contact" && <>{e.by === me ? "You" : e.by} sent a message</>}
          {e.kind === "billing" &&
            (e.check.verdict === "duplicate" ? (
              <>Invoice {e.check.invoice.id} cancelled as a duplicate</>
            ) : e.check.verdict === "real" ? (
              <>Second invoice {e.check.invoice.id} kept as real</>
            ) : (
              <>Second invoice {e.check.invoice.id}, being checked</>
            ))}
        </span>
        {e.kind === "payment" && (
          <span className="block truncate text-xs text-muted-foreground">
            “{e.reference || "no reference"}”, {how[e.method]}
          </span>
        )}
        {e.kind === "contact" && e.note && (
          <span className="block truncate text-xs text-muted-foreground">“{e.note.replace(/\s+/g, " ")}”</span>
        )}
        {e.kind === "billing" && (
          <span className="block truncate text-xs text-muted-foreground">
            Same month as {e.check.original.id} · {e.check.decidedBy === "rumli" ? "decided automatically by Rumli" : "decided by the team"}
          </span>
        )}
      </span>
      <span className="shrink-0 text-right tabular-nums">
        {(e.kind === "invoice" || e.kind === "payment") && (
          <span className={cn("block", e.kind === "payment" && "text-mint")}>{kr(e.amount)}</span>
        )}
        {e.kind === "billing" && <span className="block text-muted-foreground line-through">{kr(e.check.invoice.amount)}</span>}
        <span className="block text-xs text-muted-foreground">{fmtDate(e.date)}</span>
      </span>
    </li>
  );
}

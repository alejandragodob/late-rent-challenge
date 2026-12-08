import Link from "next/link";
import { ArrowUpRight, Banknote, CircleCheck, FileText, Mail, MapPin, PauseCircle, ShieldCheck, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import { Textarea } from "@/components/ui/textarea";
import type { ChaseRow } from "@/domain/queue";
import { DEFAULT_RULES } from "@/domain/queue";
import type { TenantDetail, TimelineEvent } from "@/domain/tenant";
import { cn, fmtDate, kr } from "@/lib/utils";
import { claimTenant, logContact, resolvePayment } from "../actions";
import { href, ret, type Nav } from "./nav";
import { Card, CardFooter, CardHeader } from "./card";

export function TenantPanel(props: {
  detail: TenantDetail;
  row?: ChaseRow;
  /** Where the tenant actually is in the queue, whatever list it was opened from. */
  waiting: boolean;
  nav: Nav;
  user: string | null;
  asOf: string;
}) {
  const { detail, row, waiting, nav, user, asOf } = props;
  const l = detail.ledger;
  const owner = row?.owner ?? null;
  const stage = l.status === "ok" ? "paid" : l.status === "needs_check" ? "hold" : !row ? "grace" : waiting ? "waiting" : "chase";

  return (
    <div className="mx-auto max-w-3xl px-8 py-8">
      {/* Header */}
      <div className="eyebrow flex items-center gap-1.5">
        <MapPin className="size-3.5" /> {l.tenant.address}
      </div>
      <div className="mt-2 flex items-center gap-3">
        <h2 className="text-3xl tracking-tight">{l.tenant.name}</h2>
        <StageBadge stage={stage} />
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

      {/* The one thing to do now */}
      <div className="mt-4">
        {stage === "hold" && <HoldCard detail={detail} nav={nav} user={user} />}
        {stage === "chase" && <ChaseCard detail={detail} row={row!} nav={nav} user={user} owner={owner} />}
        {stage === "waiting" && row && (
          <Callout icon={Mail} tone="info" title={`${row.contacts[0].by} wrote on ${fmtDate(row.contacts[0].on)}`}>
            Nothing to do. {l.tenant.name.split(" ")[0]} comes back to <b className="font-medium">Follow up</b> on{" "}
            {fmtDate(row.nextOn!)} if the money hasn&apos;t arrived, and disappears from every list the moment it does.
          </Callout>
        )}
        {stage === "grace" && (
          <Callout icon={ShieldCheck} tone="info" title="Inside the grace period">
            Late by {l.daysOverdue} days. Transfers can take a few days, so we wait until day {DEFAULT_RULES.graceDays + 1}.
          </Callout>
        )}
        {stage === "paid" && (
          <Callout icon={CircleCheck} tone="ok" title="Paid up">
            Nothing to chase.
          </Callout>
        )}
      </div>

      {/* Owner */}
      <div className="mt-4 flex items-center justify-between gap-4 rounded-2xl border border-border px-6 py-3.5 text-sm">
        <span className="flex items-center gap-2.5 text-muted-foreground">
          <UserRound className="size-4 shrink-0" />
          <span>
            {owner ? (
              <>
                Owned by <span className="text-foreground">{owner === user ? "you" : owner}</span>. The same person
                follows up every time.
              </>
            ) : (
              "Nobody owns this tenant yet. Whoever writes first becomes the owner."
            )}
          </span>
        </span>
        {owner !== user && user && l.overdue > 0 && (
          <form action={claimTenant}>
            <input type="hidden" name="ret" value={ret(nav)} />
            <input type="hidden" name="tenantId" value={l.tenant.id} />
            <Button size="sm" variant="outline">
              {owner ? "Take over" : "Take it"}
            </Button>
          </form>
        )}
      </div>

      {/* History */}
      <Card className="mt-4">
        <CardHeader title="History" aside={<span className="text-xs text-muted-foreground">Latest first</span>} />
        <ul className="divide-y divide-border">
          {detail.timeline.slice(0, 14).map((e, i) => (
            <TimelineItem key={i} e={e} />
          ))}
        </ul>
      </Card>
    </div>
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
  tone: "info" | "ok" | "warn";
  title: string;
  children: React.ReactNode;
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
        <Icon className="size-4" /> {props.title}
      </div>
      <div className="mt-1 text-sm text-muted-foreground">{props.children}</div>
    </div>
  );
}

function HoldCard({ detail, nav, user }: { detail: TenantDetail; nav: Nav; user: string | null }) {
  const l = detail.ledger;
  const first = l.tenant.name.split(" ")[0];
  return (
    <Card>
      <CardHeader
        icon={<PauseCircle className="!text-sand" />}
        title={`Don't write yet: ${first} might have paid`}
      />
      <ul className="divide-y divide-border">
        {l.possiblePayments.map((u) => (
          <li key={u.payment.id} className="flex items-center justify-between gap-4 px-6 py-3.5">
            <span className="min-w-0">
              <span className="block truncate">
                <span className="tabular-nums">{kr(u.payment.amount)}</span>
                <span className="text-muted-foreground"> on {fmtDate(u.payment.booked_at)} · </span>“
                {u.payment.reference || "no reference"}”
              </span>
              <span className="block text-xs text-muted-foreground">
                Fits {u.candidates.length} tenant{u.candidates.length === 1 ? "" : "s"}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-3">
              <Link
                href={href(nav, { section: "check", tenant: undefined, payment: u.payment.id })}
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                Compare <ArrowUpRight className="size-3" />
              </Link>
              <form action={resolvePayment}>
                <input type="hidden" name="ret" value={ret(nav)} />
                <input type="hidden" name="paymentId" value={u.payment.id} />
                <input type="hidden" name="tenantId" value={l.tenant.id} />
                <Button size="sm" variant="outline" disabled={!user}>
                  It&apos;s {first}&apos;s
                </Button>
              </form>
            </span>
          </li>
        ))}
      </ul>
      <CardFooter tone="warn">
        <ArrowUpRight className="size-4 shrink-0 text-sand" />
        {l.possiblePayments.length === 1 ? "This payment" : "These payments"} arrived without a usable reference and could
        be {first}&apos;s. Confirm one, or compare it from the payment&apos;s side.
      </CardFooter>
    </Card>
  );
}

function ChaseCard(props: { detail: TenantDetail; row: ChaseRow; nav: Nav; user: string | null; owner: string | null }) {
  const { detail, row, nav, user, owner } = props;
  const l = detail.ledger;
  const first = l.tenant.name.split(" ")[0];
  const blocked = !!owner && owner !== user;
  const followUp = row.contacts.length > 0;
  return (
    <Card>
      <form action={logContact}>
        <input type="hidden" name="ret" value={ret(nav)} />
        <input type="hidden" name="asOf" value={nav.asOf ?? ""} />
        <input type="hidden" name="tenantId" value={l.tenant.id} />
        <CardHeader
          icon={<Mail />}
          title={followUp ? `Follow up with ${first}` : `Send ${first} a first reminder`}
          aside={<Badge variant={followUp ? "warn" : "late"}>{followUp ? "Following up" : "To remind"}</Badge>}
        />
        <div className="px-6 py-4">
          <p className="text-sm text-muted-foreground">
            {followUp
              ? `Last contact: ${row.contacts[0].by} on ${fmtDate(row.contacts[0].on)}${row.contacts[0].note ? ` (“${row.contacts[0].note}”)` : ""}.`
              : `Owes ${kr(l.overdue)} since ${fmtDate(l.oldestDueAt!)}.`}{" "}
            Logging it blocks anyone else from contacting {first} for {DEFAULT_RULES.followUpAfterDays} days.
          </p>
          <Textarea name="note" placeholder="What did you say or agree? (optional)" className="mt-3" rows={2} />
        </div>
        <CardFooter>
          <span className="flex-1 text-xs">
            {!user ? "Pick who you are in the sidebar first." : blocked ? `${owner} owns ${first}. Take over to write.` : ""}
          </span>
          <Button disabled={!user || blocked}>
            <Mail /> {followUp ? "I followed up" : "I sent the reminder"}
          </Button>
        </CardFooter>
      </form>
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

function TimelineItem({ e }: { e: TimelineEvent }) {
  const Icon = { invoice: FileText, payment: Banknote, contact: Mail }[e.kind];
  const iconTone = { invoice: "text-muted-foreground", payment: "text-mint", contact: "text-sky" }[e.kind];
  const how = { invoice_ref: "matched by invoice number", name: "matched by name", name_balance: "matched by name + balance", manual: "confirmed by a person" };

  return (
    <li className="flex items-center gap-3 px-6 py-3 text-sm">
      <Icon className={cn("size-4 shrink-0", iconTone)} />
      <span className="min-w-0 flex-1">
        <span className="block truncate">
          {e.kind === "invoice" && <>Invoice {e.period} due</>}
          {e.kind === "payment" && <>Paid</>}
          {e.kind === "contact" && <>{e.by} wrote</>}
        </span>
        {e.kind === "payment" && (
          <span className="block truncate text-xs text-muted-foreground">
            “{e.reference || "no reference"}”, {how[e.method]}
          </span>
        )}
        {e.kind === "contact" && e.note && (
          <span className="block truncate text-xs text-muted-foreground">“{e.note}”</span>
        )}
      </span>
      <span className="shrink-0 text-right tabular-nums">
        {e.kind !== "contact" && <span className={cn("block", e.kind === "payment" && "text-mint")}>{kr(e.amount)}</span>}
        <span className="block text-xs text-muted-foreground">{fmtDate(e.date)}</span>
      </span>
    </li>
  );
}

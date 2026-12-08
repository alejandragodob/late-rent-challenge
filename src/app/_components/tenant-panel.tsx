import Link from "next/link";
import { ArrowUpRight, Banknote, CircleCheck, FileText, Mail, MapPin, PauseCircle, ShieldCheck, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ChaseRow } from "@/domain/queue";
import { DEFAULT_RULES } from "@/domain/queue";
import type { TenantDetail, TimelineEvent } from "@/domain/tenant";
import { cn, fmtDate, kr } from "@/lib/utils";
import { claimTenant, logContact, resolvePayment } from "../actions";
import { href, ret, type Nav } from "./nav";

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
      <div className="flex items-start justify-between gap-6">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-semibold tracking-tight">{l.tenant.name}</h2>
            <StageBadge stage={stage} />
          </div>
          <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-3.5" /> {l.tenant.address} · rent {kr(l.tenant.rent)}
          </p>
        </div>
        <div className="text-right">
          <div className="text-3xl font-semibold tabular-nums tracking-tight">{kr(l.overdue)}</div>
          <div className="text-sm text-muted-foreground">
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
      </div>

      {/* The one thing to do now */}
      <div className="mt-6">
        {stage === "hold" && <HoldCard detail={detail} nav={nav} user={user} />}
        {stage === "chase" && <ChaseCard detail={detail} row={row!} nav={nav} user={user} owner={owner} />}
        {stage === "waiting" && row && (
          <Callout icon={Mail} tone="info" title={`${row.contacts[0].by} wrote on ${fmtDate(row.contacts[0].on)}`}>
            Nothing to do. {l.tenant.name.split(" ")[0]} comes back to <b>Follow up</b> on {fmtDate(row.nextOn!)} if
            the money hasn&apos;t arrived, and disappears from every list the moment it does.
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
      <div className="mt-4 flex items-center justify-between rounded-lg border border-border bg-background px-4 py-3 text-sm">
        <span className="flex items-center gap-2 text-muted-foreground">
          <UserRound className="size-4 shrink-0" />
          <span>
            {owner ? (
              <>
                Owned by <b className="text-foreground">{owner === user ? "you" : owner}</b>. The same person follows up
                every time.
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

      {/* Year at a glance */}
      <section className="mt-8">
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="text-sm font-medium">Last 12 months</h3>
          <span className="text-xs text-muted-foreground">
            Paid late {l.history.late} of {l.history.of} times
          </span>
        </div>
        <MonthStrip detail={detail} asOf={asOf} />
      </section>

      {/* Timeline */}
      <section className="mt-8">
        <h3 className="mb-3 text-sm font-medium">History</h3>
        <ol className="relative ml-2 border-l border-border">
          {detail.timeline.slice(0, 14).map((e, i) => (
            <TimelineItem key={i} e={e} />
          ))}
        </ol>
      </section>
    </div>
  );
}

function StageBadge({ stage }: { stage: string }) {
  const map: Record<string, [string, Parameters<typeof Badge>[0]["variant"]]> = {
    chase: ["Late", "late"],
    hold: ["On hold", "warn"],
    waiting: ["Waiting", "info"],
    grace: ["Grace period", "default"],
    paid: ["Paid", "ok"],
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
    info: "border-indigo-200 bg-indigo-50/60 text-indigo-950",
    ok: "border-emerald-200 bg-emerald-50/60 text-emerald-950",
    warn: "border-amber-200 bg-amber-50 text-amber-950",
  };
  return (
    <div className={cn("rounded-xl border p-4", tones[props.tone])}>
      <div className="flex items-center gap-2 font-medium">
        <Icon className="size-4" /> {props.title}
      </div>
      <div className="mt-1 text-sm opacity-80">{props.children}</div>
    </div>
  );
}

function HoldCard({ detail, nav, user }: { detail: TenantDetail; nav: Nav; user: string | null }) {
  const l = detail.ledger;
  const first = l.tenant.name.split(" ")[0];
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
      <div className="flex items-center gap-2 font-medium">
        <PauseCircle className="size-4" /> Don&apos;t write yet: {first} might have paid
      </div>
      <p className="mt-1 text-sm opacity-80">
        {l.possiblePayments.length === 1 ? "This payment" : "These payments"} arrived without a usable reference and
        could be {first}&apos;s. Confirm, or check it from the payment&apos;s side.
      </p>
      <ul className="mt-3 divide-y divide-amber-200 rounded-lg border border-amber-200 bg-white/70">
        {l.possiblePayments.map((u) => (
          <li key={u.payment.id} className="flex items-center justify-between gap-4 px-3 py-2.5 text-sm">
            <span>
              <b className="tabular-nums">{kr(u.payment.amount)}</b> on {fmtDate(u.payment.booked_at)} ·{" "}
              <code className="rounded bg-amber-100 px-1">{u.payment.reference || "no reference"}</code>
              <span className="block text-xs opacity-70">
                Fits {u.candidates.length} tenant{u.candidates.length === 1 ? "" : "s"}
              </span>
            </span>
            <span className="flex shrink-0 gap-2">
              <Link
                href={href(nav, { section: "check", tenant: undefined, payment: u.payment.id })}
                className="inline-flex items-center gap-1 text-xs font-medium text-amber-900 hover:underline"
              >
                Compare <ArrowUpRight className="size-3" />
              </Link>
              <form action={resolvePayment}>
                <input type="hidden" name="ret" value={ret(nav)} />
                <input type="hidden" name="paymentId" value={u.payment.id} />
                <input type="hidden" name="tenantId" value={l.tenant.id} />
                <Button size="sm" variant="warning" disabled={!user}>
                  It&apos;s {first}&apos;s
                </Button>
              </form>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ChaseCard(props: { detail: TenantDetail; row: ChaseRow; nav: Nav; user: string | null; owner: string | null }) {
  const { detail, row, nav, user, owner } = props;
  const l = detail.ledger;
  const first = l.tenant.name.split(" ")[0];
  const blocked = !!owner && owner !== user;
  const followUp = row.contacts.length > 0;
  return (
    <form action={logContact} className="rounded-xl border border-border bg-background p-4 shadow-xs">
      <input type="hidden" name="ret" value={ret(nav)} />
      <input type="hidden" name="asOf" value={nav.asOf ?? ""} />
      <input type="hidden" name="tenantId" value={l.tenant.id} />
      <div className="flex items-center gap-2 font-medium">
        <Mail className="size-4" /> {followUp ? `Follow up with ${first}` : `Send ${first} a first reminder`}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {followUp
          ? `Last contact: ${row.contacts[0].by} on ${fmtDate(row.contacts[0].on)}${row.contacts[0].note ? ` (“${row.contacts[0].note}”)` : ""}.`
          : `Owes ${kr(l.overdue)} since ${fmtDate(l.oldestDueAt!)}.`}{" "}
        Logging it blocks anyone else from contacting {first} for {DEFAULT_RULES.followUpAfterDays} days.
      </p>
      <Textarea name="note" placeholder="What did you say or agree? (optional)" className="mt-3" rows={2} />
      <div className="mt-3 flex items-center justify-between">
        <span className="text-xs text-muted-foreground">
          {!user ? "Pick who you are in the sidebar first." : blocked ? `${owner} owns ${first}. Take over to write.` : ""}
        </span>
        <Button disabled={!user || blocked}>
          <Mail /> {followUp ? "I followed up" : "I sent the reminder"}
        </Button>
      </div>
    </form>
  );
}

function MonthStrip({ detail }: { detail: TenantDetail; asOf: string }) {
  const months = detail.ledger.months.slice(-12);
  return (
    <div>
      <div className="grid grid-cols-12 gap-1">
        {months.map((m) => {
          const tone = !m.settledOn ? "bg-red-500" : m.onTime ? "bg-emerald-500" : "bg-amber-400";
          const label = !m.settledOn
            ? "not paid"
            : m.onTime
              ? `on time (${fmtDate(m.settledOn)})`
              : `late, paid ${fmtDate(m.settledOn)}`;
          return (
            <div key={m.invoice.id} title={`${m.invoice.period}: ${label}`} className="flex flex-col items-center gap-1">
              <div className={cn("h-7 w-full rounded", tone)} />
              <span className="text-[10px] text-muted-foreground">
                {new Date(m.invoice.due_at).toLocaleDateString("en-GB", { month: "short" })}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-4 text-xs text-muted-foreground">
        <Legend className="bg-emerald-500" label="On time" />
        <Legend className="bg-amber-400" label="Paid late" />
        <Legend className="bg-red-500" label="Not paid" />
      </div>
    </div>
  );
}

const Legend = ({ className, label }: { className: string; label: string }) => (
  <span className="flex items-center gap-1.5">
    <span className={cn("size-2.5 rounded-sm", className)} /> {label}
  </span>
);

function TimelineItem({ e }: { e: TimelineEvent }) {
  const icon =
    e.kind === "invoice" ? (
      <FileText className="size-3.5" />
    ) : e.kind === "payment" ? (
      <Banknote className="size-3.5" />
    ) : (
      <Mail className="size-3.5" />
    );
  const dot = { invoice: "bg-muted text-muted-foreground", payment: "bg-emerald-100 text-emerald-700", contact: "bg-indigo-100 text-indigo-700" }[e.kind];
  const how = { invoice_ref: "matched by invoice number", name: "matched by name", name_balance: "matched by name + balance", manual: "confirmed by a person" };

  return (
    <li className="mb-4 ml-5">
      <span className={cn("absolute -left-3 flex size-6 items-center justify-center rounded-full ring-4 ring-canvas", dot)}>
        {icon}
      </span>
      <div className="flex items-baseline justify-between gap-4 text-sm">
        <span>
          {e.kind === "invoice" && <>Invoice {e.period} due</>}
          {e.kind === "payment" && (
            <>
              Paid <span className="text-muted-foreground">· “{e.reference || "no reference"}”, {how[e.method]}</span>
            </>
          )}
          {e.kind === "contact" && (
            <>
              {e.by} wrote{e.note && <span className="text-muted-foreground"> · “{e.note}”</span>}
            </>
          )}
        </span>
        <span className="shrink-0 tabular-nums text-muted-foreground">
          {e.kind !== "contact" && <span className={e.kind === "payment" ? "text-emerald-700" : ""}>{kr(e.amount)} · </span>}
          {fmtDate(e.date)}
        </span>
      </div>
    </li>
  );
}

import Link from "next/link";
import { ArrowUpRight, ChevronRight, CircleCheck, Hourglass, Mail, PauseCircle, Repeat, Sparkles } from "lucide-react";
import type { Overview, MonthCollection, Activity } from "@/domain/overview";
import type { DuplicateCheck } from "@/domain/duplicates";
import type { MatchMethod } from "@/domain/types";
import { cn, fmtDate, kr } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Money } from "@/components/ui/money";
import { Card, CardHeader } from "./card";
import { TenantAvatar, UnknownSender } from "./tenant-avatar";
import { href, open, type Filter, type Nav } from "./nav";

const month = (period: string, opts: Intl.DateTimeFormatOptions = { month: "long", year: "numeric" }) =>
  new Date(`${period}-01`).toLocaleDateString("en-GB", opts);

/**
 * The Rent dashboard: how this month's collection is going, what's owed, what needs a person,
 * and what happened this week. Every number links to the tenants behind it.
 */
export function OverviewScreen(props: {
  o: Overview;
  nav: Nav;
  settled: DuplicateCheck[];
  /** What the signed-in person's own tenants need. */
  mine: Record<Filter, number>;
}) {
  const { o, nav, settled, mine } = props;
  const m = o.thisMonth;
  const collected = m.billed - m.outstanding;

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-2 pb-10">
      <div className="pt-2 pb-2">
        <div className="eyebrow">{month(m.period)}</div>
        <h1 className="mt-1 font-serif text-3xl">Rent overview</h1>
      </div>

      {/* Row 1: this month, and the two numbers that matter */}
      <div className="grid grid-cols-3 gap-4">
        <Card className="col-span-2">
          <div className="px-6 pt-5 pb-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-sm text-muted-foreground">Collected for {month(m.period, { month: "long" })}</div>
                <Money amount={collected} className="mt-1" />
                <div className="mt-1 text-sm text-muted-foreground">of {kr(m.billed)} billed</div>
              </div>
              <div className="text-right">
                <div className="text-3xl font-light tabular-nums">{Math.round((collected / m.billed) * 100)}%</div>
                <div className="text-xs text-muted-foreground">collected</div>
              </div>
            </div>
            <UnitBar m={m} className="mt-6 h-3" />
            <Legend m={m} className="mt-3" />
          </div>
        </Card>

        <div className="grid gap-4">
          <Card>
            <div className="px-6 py-5">
              <div className="text-sm text-muted-foreground">Owed right now</div>
              <Money amount={o.outstanding.amount} className="mt-1 [&>span:first-child]:text-3xl" />
              <div className="mt-1 text-sm text-muted-foreground">
                by {o.outstanding.tenants} tenants, across all months
              </div>
            </div>
          </Card>
          <Link href={href(nav, { view: "review", filter: "all" })} className="group block">
            <Card className="h-full transition-colors group-hover:border-foreground/30">
              <div className="px-6 py-5">
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  Needs attention <ArrowUpRight className="size-4 transition-transform group-hover:-translate-y-0.5" />
                </div>
                <div className="mt-1 text-4xl font-light tabular-nums">{mine.all}</div>
                <div className="mt-1 text-sm text-muted-foreground">of your tenants need something</div>
              </div>
            </Card>
          </Link>
        </div>
      </div>

      {/* Row 2: what needs a person, and who owes most */}
      <div className="grid grid-cols-2 gap-4">
        <Card>
          <CardHeader title="Your day" />
          <ul className="divide-y divide-border">
            <Todo nav={nav} filter="check" icon={PauseCircle} n={mine.check} label="Check a payment first"
              hint="Money came in that might be theirs" />
            <Todo nav={nav} filter="remind" icon={Mail} n={mine.remind} label="Send a first reminder"
              hint="Late, not contacted yet" />
            <Todo nav={nav} filter="follow" icon={Repeat} n={mine.follow} label="Follow up"
              hint="Still unpaid a week after your message" />
            <Todo nav={nav} filter="waiting" icon={Hourglass} n={mine.waiting} label="Waiting"
              hint="Nothing to do until they're back" />
          </ul>
          {settled.length > 0 && (
            <div className="border-t border-border bg-mint-soft/40 px-6 py-3.5 text-sm">
              <div className="flex items-center gap-2 text-foreground/85">
                <Sparkles className="size-4 shrink-0 text-mint" />
                Handled by Rumli, nothing to do
              </div>
              <ul className="mt-1.5 space-y-1 pl-6">
                {settled.map((c) => (
                  <li key={c.invoice.id}>
                    <Link href={open(nav, { invoice: c.invoice.id })} className="text-muted-foreground hover:text-foreground">
                      {c.invoice.id} for {c.invoice.tenant}{" "}
                      {c.verdict === "duplicate" ? `cancelled as a copy of ${c.original.id}` : "kept as a real invoice"}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Owes the most" aside={<span className="text-xs text-muted-foreground">All months</span>} />
          <ul className="divide-y divide-border">
            {o.topArrears.map((l) => (
              <li key={l.tenant.id}>
                <Link href={open(nav, { tenant: l.tenant.id })} className="flex items-center gap-3 px-6 py-3 hover:bg-raised/50">
                  <TenantAvatar id={l.tenant.id} name={l.tenant.name} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{l.tenant.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {l.open.length} month{l.open.length === 1 ? "" : "s"} unpaid · {l.daysOverdue} days late
                      {l.status === "needs_check" && " · a payment might be theirs"}
                    </span>
                  </span>
                  <span className="text-sm tabular-nums">{kr(l.overdue)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Row 3: the year, and this week */}
      <div className="grid grid-cols-3 gap-4">
        <Card className="col-span-2">
          <CardHeader title="The last 12 months" aside={<Legend m={null} />} />
          <YearChart months={o.months} />
        </Card>
        <Card>
          <CardHeader title="This week" aside={<span className="text-xs text-muted-foreground">From the bank</span>} />
          <ul className="max-h-[22rem] divide-y divide-border overflow-y-auto">
            {o.activity.length === 0 && <li className="px-6 py-8 text-center text-sm text-muted-foreground">Quiet week.</li>}
            {o.activity.map((a) => (
              <ActivityRow key={a.kind === "payment" ? a.payment.id : `${a.tenantId}-${a.date}`} a={a} nav={nav} />
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function Todo(props: { nav: Nav; filter: Exclude<Filter, "all">; icon: typeof Mail; n: number; label: string; hint: string }) {
  const { nav, filter, icon: Icon, n, label, hint } = props;
  return (
    <li>
      <Link
        href={href(nav, { view: "review", filter })}
        className={cn("flex items-center gap-4 px-6 py-3.5 hover:bg-raised/50", n === 0 && "opacity-55")}
      >
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm">{label}</span>
          <span className="block text-xs text-muted-foreground">{hint}</span>
        </span>
        <span className="text-xl font-light tabular-nums">{n}</span>
        <ChevronRight className="size-4 text-muted-foreground" />
      </Link>
    </li>
  );
}

const SEGMENTS = [
  { key: "onTime", label: "Paid on time", fill: "bg-chart-ontime" },
  { key: "late", label: "Paid late", fill: "bg-chart-late" },
  { key: "unpaid", label: "Not paid yet", fill: "bg-chart-unpaid" },
] as const;

/** One month's units as a horizontal bar: on time, late, not paid. */
function UnitBar({ m, className }: { m: MonthCollection; className?: string }) {
  return (
    <div className={cn("flex gap-[2px] overflow-hidden rounded-full", className)} role="img"
      aria-label={`${m.onTime} paid on time, ${m.late} paid late, ${m.unpaid} not paid yet, of ${m.units} units`}>
      {SEGMENTS.map((s) =>
        m[s.key] > 0 ? (
          <div key={s.key} className={s.fill} style={{ flexGrow: m[s.key] }} title={`${s.label}: ${m[s.key]} of ${m.units}`} />
        ) : null,
      )}
    </div>
  );
}

function Legend({ m, className }: { m: MonthCollection | null; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground", className)}>
      {SEGMENTS.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <span className={cn("size-2.5 rounded-sm", s.fill)} />
          {s.label}
          {m && <span className="text-foreground tabular-nums">{m[s.key]}</span>}
        </li>
      ))}
      {m && <li className="ml-auto">{m.units} units</li>}
    </ul>
  );
}

/** Each month as a stacked column of its units, oldest first. Hover a column for its numbers. */
function YearChart({ months }: { months: MonthCollection[] }) {
  const max = Math.max(...months.map((m) => m.units), 1);
  return (
    <div className="px-6 pt-5 pb-4">
      <div className="relative flex h-56 items-end gap-2">
        {/* recessive gridlines at 50% and 100% */}
        <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-border/70" />
        <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-border/40" />
        {months.map((m) => (
          <div
            key={m.period}
            className="group relative flex h-full flex-1 flex-col-reverse gap-[2px]"
            title={`${month(m.period)}: ${m.onTime} on time, ${m.late} late, ${m.unpaid} not paid${m.outstanding ? ` (${kr(m.outstanding)} owed)` : ""}`}
          >
            {SEGMENTS.map((s, i) =>
              m[s.key] > 0 ? (
                <div
                  key={s.key}
                  className={cn(s.fill, "transition-opacity group-hover:opacity-85", i === lastFilled(m) && "rounded-t")}
                  style={{ height: `calc(${(m[s.key] / max) * 100}% - 2px)` }}
                />
              ) : null,
            )}
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2 text-center text-[11px] text-muted-foreground">
        {months.map((m) => (
          <span key={m.period} className="flex-1">
            {month(m.period, { month: "short" })}
          </span>
        ))}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Each column is the {months.at(-1)?.units ?? 0} units billed that month. Recent months still have unpaid rent
        because payments pay off the oldest debt first.
      </p>
      <table className="sr-only">
        <caption>Rent units per month</caption>
        <thead>
          <tr><th>Month</th><th>On time</th><th>Late</th><th>Not paid</th></tr>
        </thead>
        <tbody>
          {months.map((m) => (
            <tr key={m.period}><td>{month(m.period)}</td><td>{m.onTime}</td><td>{m.late}</td><td>{m.unpaid}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const lastFilled = (m: MonthCollection) => SEGMENTS.map((s) => m[s.key] > 0).lastIndexOf(true);

export const METHOD: Record<MatchMethod, string> = {
  invoice_ref: "by invoice no.",
  name: "by name",
  name_balance: "by name + balance",
  manual: "placed by the team",
};

function ActivityRow({ a, nav }: { a: Activity; nav: Nav }) {
  if (a.kind === "contact") {
    return (
      <li>
        <Link href={open(nav, { tenant: a.tenantId })} className="flex items-center gap-3 px-6 py-3 hover:bg-raised/50">
          <Avatar name={a.by} size={28} />
          <span className="min-w-0 flex-1 text-sm">
            <span className="block truncate">{a.by} wrote to {a.tenant}</span>
            <span className="block text-xs text-muted-foreground">{fmtDate(a.date)}</span>
          </span>
          <Mail className="size-4 text-muted-foreground" />
        </Link>
      </li>
    );
  }
  const placed = a.tenantId !== null;
  return (
    <li>
      <Link
        href={placed ? open(nav, { tenant: a.tenantId! }) : open(nav, { payment: a.payment.id })}
        className="flex items-center gap-3 px-6 py-3 hover:bg-raised/50"
      >
        {placed ? <TenantAvatar id={a.tenantId!} name={a.tenant ?? ""} size={28} /> : <UnknownSender size={28} />}
        <span className="min-w-0 flex-1 text-sm">
          <span className="block truncate">{placed ? a.tenant : `“${a.payment.reference || "no reference"}”`}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {fmtDate(a.date)} · {placed ? METHOD[a.method!] : "couldn't place it"}
          </span>
        </span>
        <span className="flex items-center gap-1.5 text-sm tabular-nums">
          {placed && <CircleCheck className="size-3.5 text-mint" />}
          {kr(a.payment.amount)}
        </span>
      </Link>
    </li>
  );
}

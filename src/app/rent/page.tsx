import Link from "next/link";
import { cn } from "@/lib/utils";
import { ArrowRight, X } from "lucide-react";
import { loadState, payments } from "@/server/state";
import { buildOverview, isMonthStatus, monthInvoices, type MonthCollection, type MonthInvoice, type MonthStatus } from "@/domain/overview";
import type { MatchMethod } from "@/domain/types";
import { PageHead, RentTabs, Shell, Tile } from "../_ui/shell";
import { TenantAvatar, UnknownSender } from "../_ui/tenant-avatar";
import { ctxFrom, day, dkk, monthName, num, tenantHref, url, LATE, RENT, type Ctx } from "../_ui/ctx";

export const dynamic = "force-dynamic";
export const metadata = { title: "Rent · Rumli" };

const METHOD: Record<MatchMethod, string> = {
  invoice_ref: "by invoice number",
  name: "by name",
  name_balance: "by name and balance",
  manual: "placed by the team",
};

/** Rent at a glance: this month's collection, the last 12 months, who owes most, and what the bank sent. */
export default async function RentPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const ctx = ctxFrom(q);
  const { rec, queue, list, contacts } = await loadState(ctx.asOf, ctx.me);
  const o = buildOverview({ rec, queue, payments, contacts });
  const m = o.thisMonth;
  const collected = m.billed - m.outstanding;
  const pct = (x: number, of: number) => (of ? Math.round((x / of) * 1000) / 10 : 0);
  const toCheck = queue.checkPayments.length + queue.checkInvoices.length;
  const bank = o.activity.filter((a) => a.kind === "payment");
  const seg = isMonthStatus(q.seg) ? q.seg : null;
  const segRows = seg ? monthInvoices(m.period, rec.ledgers, seg, ctx.asOf) : [];
  const due = rec.ledgers.flatMap((l) => l.months).map((x) => x.invoice).filter((i) => i.period === m.period)[0];

  return (
    <Shell ctx={ctx} active="rent" page={RENT} crumbs={[{ label: "Overview", href: url(ctx, "/") }, { label: "Rent" }]}>
      <RentTabs ctx={ctx} on="overview" late={list.summary.late} />
      <PageHead
        title="Rent"
        sub={`${monthName(m.period)} ${m.period.slice(0, 4)}: ${m.units} invoices${due ? `, due ${day(due.due_at)}` : ""}. Bank feed synced ${day(ctx.asOf, true)}.`}
      />

      <section aria-label="Key figures" className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
        <Tile label={`Invoiced for ${monthName(m.period)}`} value={<>{num(m.billed)} <span className="text-lg text-muted">DKK</span></>} sub={`${m.units} invoices`} />
        <Tile label="Collected so far" value={<>{num(collected)} <span className="text-lg text-muted">DKK</span></>}>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-ground" aria-hidden>
            <div className="h-full rounded-full bg-accent" style={{ width: `${pct(collected, m.billed)}%` }} />
          </div>
          <div className="mt-1 text-[13px] text-muted">{pct(collected, m.billed).toLocaleString("en-GB")}% of what was invoiced</div>
        </Tile>
        <Tile label="Owed now, all months" value={<>{num(o.outstanding.amount)} <span className="text-lg text-muted">DKK</span></>} tone="warn" sub={`${o.outstanding.tenants} late tenants`}>
          <TileLink href={url(ctx, LATE)}>Open late rent</TileLink>
        </Tile>
        <Tile label="Payments to check" value={toCheck} sub={toCheck ? "Rumli couldn't place them on its own" : "Every payment is placed"}>
          {toCheck > 0 && <TileLink href={`${url(ctx, LATE)}#check`}>Check them</TileLink>}
        </Tile>
      </section>

      <ThisMonth m={m} ctx={ctx} seg={seg} rows={segRows} />
      <Months months={o.months} />

      <div className="grid gap-7 lg:grid-cols-2">
        <section aria-labelledby="top-title" className="card">
          <div className="border-b border-line px-5 py-4">
            <h2 id="top-title" className="text-[17px] font-semibold">Owes the most</h2>
            <p className="text-[13px] text-muted">All open invoices, oldest first</p>
          </div>
          <ul>
            {o.topArrears.map((l) => (
              <li key={l.tenant.id} className="flex items-center gap-3 border-b border-row px-5 py-3.5 last:border-0">
                <TenantAvatar id={l.tenant.id} name={l.tenant.name} size={36} />
                <div className="min-w-0 flex-1">
                  <Link href={tenantHref(ctx, l.tenant.id)} className="font-semibold hover:underline">
                    {l.tenant.name}
                  </Link>
                  <div className="text-[13px] text-muted">
                    {l.open.length} {l.open.length === 1 ? "invoice" : "invoices"} since {monthName(l.open[0].invoice.period)} · {l.daysOverdue} days late
                  </div>
                </div>
                <div className="display text-[15px] whitespace-nowrap">{dkk(l.overdue)}</div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="bank-title" className="card">
          <div className="border-b border-line px-5 py-4">
            <h2 id="bank-title" className="text-[17px] font-semibold">From the bank, last 7 days</h2>
            <p className="text-[13px] text-muted">
              {bank.filter((b) => b.kind === "payment" && b.tenantId).length} of {bank.length} placed automatically
            </p>
          </div>
          <ul className="max-h-[420px] overflow-y-auto">
            {bank.map((b) =>
              b.kind !== "payment" ? null : (
                <li key={b.payment.id} className="flex items-center gap-3 border-b border-row px-5 py-3 last:border-0">
                  {b.tenantId ? <TenantAvatar id={b.tenantId} name={b.tenant ?? ""} size={32} /> : <UnknownSender size={32} />}
                  <div className="min-w-0 flex-1 text-sm">
                    {b.tenantId ? (
                      <Link href={tenantHref(ctx, b.tenantId)} className="font-medium hover:underline">
                        {b.tenant}
                      </Link>
                    ) : (
                      <a href={`${url(ctx, LATE)}#check`} className="font-medium text-warn-ink hover:underline">
                        Not placed: to check
                      </a>
                    )}
                    <div className="truncate text-[13px] text-muted">
                      {day(b.date)} ·{" "}
                      {b.payment.reference ? <code className="font-mono">&ldquo;{b.payment.reference}&rdquo;</code> : <i>no reference</i>}
                      {b.method ? ` · ${METHOD[b.method]}` : ""}
                    </div>
                  </div>
                  <div className="display text-[15px] whitespace-nowrap">{dkk(b.payment.amount)}</div>
                </li>
              ),
            )}
          </ul>
        </section>
      </div>
    </Shell>
  );
}

function TileLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="mt-auto inline-flex min-h-11 items-center gap-1 pt-1 text-sm font-medium text-accent hover:underline">
      {children} <ArrowRight className="size-4" aria-hidden />
    </Link>
  );
}

const SERIES = [
  { key: "onTime", label: "Paid on time", color: "var(--chart-ontime)" },
  { key: "late", label: "Paid late", color: "var(--chart-late)" },
  { key: "unpaid", label: "Not paid yet", color: "var(--chart-unpaid)" },
] as const;

function Legend({ m }: { m?: MonthCollection }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted">
      {SERIES.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
          {s.label}
          {m && <b className="font-semibold text-ink tabular-nums">{m[s.key]}</b>}
        </li>
      ))}
    </ul>
  );
}

const segHref = (ctx: Ctx, seg: MonthStatus | null) => `${url(ctx, RENT, { seg: seg ?? undefined })}#month`;

/**
 * This month's invoices as one bar: paid on time, paid late, not paid yet. Each part of the
 * bar and each legend entry is a link (`?seg=late`) that lists the invoices behind it
 * underneath; clicking the open one again closes it. The list always matches the count,
 * because both come from the same rules (`monthInvoices`, tested).
 */
function ThisMonth({ m, ctx, seg, rows }: { m: MonthCollection; ctx: Ctx; seg: MonthStatus | null; rows: MonthInvoice[] }) {
  const open = SERIES.find((s) => s.key === seg);
  return (
    <section id="month" aria-labelledby="month-title" className="card scroll-mt-6 p-5">
      <h2 id="month-title" className="text-[17px] font-semibold">{monthName(m.period)} so far</h2>
      <p className="text-[13px] text-muted">The {m.units} invoices, by whether they&apos;re paid. Click a part to see who.</p>
      <div className="mt-4 flex h-9 gap-[2px]" aria-hidden>
        {SERIES.map((s) =>
          m[s.key] ? (
            <Link
              key={s.key}
              href={segHref(ctx, seg === s.key ? null : s.key)}
              scroll={false}
              tabIndex={-1}
              title={`${s.label}: ${m[s.key]}. Click to see who.`}
              style={{ flexGrow: m[s.key], background: s.color }}
              className={cn(
                "block transition-[opacity,transform] first:rounded-l-md last:rounded-r-md hover:opacity-85",
                seg && seg !== s.key && "opacity-30 hover:opacity-60",
              )}
            />
          ) : null,
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-2" aria-label={`${monthName(m.period)}: ${m.onTime} paid on time, ${m.late} paid late, ${m.unpaid} not paid yet, of ${m.units}. Pick one to see who.`}>
        {SERIES.map((s) => (
          <li key={s.key}>
            <Link
              href={segHref(ctx, seg === s.key ? null : s.key)}
              scroll={false}
              aria-current={seg === s.key ? "true" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm transition-colors",
                seg === s.key ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink hover:bg-ground",
              )}
            >
              <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
              {s.label}
              <b className="font-semibold tabular-nums">{m[s.key]}</b>
            </Link>
          </li>
        ))}
      </ul>

      {open && (
        <div className="mt-4 rounded-[10px] border border-line">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
            <h3 className="text-sm font-semibold">
              {open.label} · {rows.length} {rows.length === 1 ? "tenant" : "tenants"}
              {seg === "unpaid" && <span className="font-normal text-muted"> · {dkk(rows.reduce((t, r) => t + r.remaining, 0))} still owed</span>}
            </h3>
            <div className="flex items-center gap-1">
              {seg === "unpaid" && (
                <Link href={url(ctx, LATE)} className="inline-flex min-h-11 items-center gap-1 px-2 text-sm font-medium text-accent hover:underline">
                  Chase them in Late rent <ArrowRight className="size-4" aria-hidden />
                </Link>
              )}
              <Link href={segHref(ctx, null)} scroll={false} aria-label="Close the list" className="grid size-11 place-items-center rounded-full text-muted hover:bg-ground hover:text-ink">
                <X className="size-4" aria-hidden />
              </Link>
            </div>
          </div>
          {rows.length ? (
            <ul className="max-h-[360px] overflow-y-auto">
              {rows.map((r) => (
                <li key={r.invoiceId} className="flex items-center gap-3 border-b border-row px-4 py-2.5 last:border-0">
                  <TenantAvatar id={r.tenant.id} name={r.tenant.name} size={32} />
                  <div className="min-w-0 flex-1 text-sm">
                    <Link href={tenantHref(ctx, r.tenant.id)} className="font-medium hover:underline">
                      {r.tenant.name}
                    </Link>
                    <div className="text-[13px] text-muted">
                      <code className="font-mono">{r.invoiceId}</code> ·{" "}
                      {r.status === "unpaid"
                        ? `${r.daysLate} ${r.daysLate === 1 ? "day" : "days"} overdue`
                        : r.status === "late"
                          ? `paid ${day(r.settledOn!)}, ${r.daysLate} ${r.daysLate === 1 ? "day" : "days"} late`
                          : `paid ${day(r.settledOn!)}`}
                    </div>
                  </div>
                  <div className="display text-[15px] whitespace-nowrap">{dkk(r.status === "unpaid" ? r.remaining : r.amount)}</div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-3 text-sm text-muted">Nobody yet.</p>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * The last 12 months, one stacked column each: how many invoices were paid on time, paid
 * late, or are still unpaid. Same three colours as above, a legend, a hover title per
 * segment, and the numbers as a table for anyone who can't read the colours.
 */
function Months({ months }: { months: MonthCollection[] }) {
  const W = 760, H = 240, padL = 36, padB = 28, padT = 12;
  const max = Math.max(...months.map((m) => m.units), 1);
  const bw = (W - padL) / months.length;
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  const ticks = [0, Math.round(max / 2), max];
  const summary = `Invoices per month, paid on time, paid late or not paid: ${months.map((m) => `${monthName(m.period, "short")} ${m.onTime} on time, ${m.late} late, ${m.unpaid} unpaid`).join("; ")}.`;
  return (
    <section aria-labelledby="months-title" className="card p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="months-title" className="text-[17px] font-semibold">The last 12 months</h2>
          <p className="text-[13px] text-muted">Invoices per month. Fewer are paid on time each month.</p>
        </div>
        <Legend />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="mt-4 w-full">
        {ticks.map((g) => (
          <g key={g}>
            <line x1={padL} x2={W} y1={y(g)} y2={y(g)} stroke="var(--row)" />
            <text x={padL - 8} y={y(g) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">{g}</text>
          </g>
        ))}
        {months.map((m, i) => {
          const x = padL + i * bw + 8;
          const w = bw - 16;
          let base = 0;
          const current = i === months.length - 1;
          return (
            <g key={m.period}>
              {SERIES.map((s) => {
                const v = m[s.key];
                if (!v) return null;
                const y0 = y(base), y1 = y(base + v);
                base += v;
                // 2px surface gap between segments
                return (
                  <rect key={s.key} x={x} y={y1 + 1} width={w} height={Math.max(0, y0 - y1 - 2)} rx={2} fill={s.color}>
                    <title>{`${monthName(m.period)}: ${v} ${s.label.toLowerCase()}`}</title>
                  </rect>
                );
              })}
              <text x={x + w / 2} y={H - 8} textAnchor="middle" fontSize="11" fill={current ? "var(--ink)" : "var(--muted)"} fontWeight={current ? 600 : 400}>
                {current ? `${monthName(m.period, "short")} so far` : monthName(m.period, "short")}
              </text>
            </g>
          );
        })}
      </svg>
      <details className="mt-2">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-accent">Show as a table</summary>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm tabular-nums">
            <thead className="text-[13px] text-muted">
              <tr className="border-b border-line text-left">
                <th scope="col" className="py-2 font-medium">Month</th>
                {SERIES.map((s) => (
                  <th key={s.key} scope="col" className="py-2 text-right font-medium">{s.label}</th>
                ))}
                <th scope="col" className="py-2 text-right font-medium">Still owed</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.period} className="border-b border-row last:border-0">
                  <th scope="row" className="py-2 text-left font-normal">{monthName(m.period)} {m.period.slice(0, 4)}</th>
                  <td className="py-2 text-right">{m.onTime}</td>
                  <td className="py-2 text-right">{m.late}</td>
                  <td className="py-2 text-right">{m.unpaid}</td>
                  <td className="py-2 text-right">{num(m.outstanding)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

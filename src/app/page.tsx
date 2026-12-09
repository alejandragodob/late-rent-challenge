import Link from "next/link";
import { AlertTriangle, ArrowRight, Banknote, Mail, MessageCircle, RefreshCw, Sparkles } from "lucide-react";
import { loadState, payments } from "@/server/state";
import { buildOverview, type MonthCollection } from "@/domain/overview";
import { needsAttention, type AttentionItem } from "@/domain/attention";
import { buildFeed, type FeedItem } from "@/domain/activity";
import { waitingOn, type Thread } from "@/domain/comments";
import { TONE_LABEL } from "@/domain/draft";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { buttonVariants } from "@/components/ui/button";
import { PageHead, Shell, Tile } from "./_ui/shell";
import { LiveNow } from "./_ui/presence";
import { Drafting, Toasts } from "./_ui/page-bits";
import { ctxFrom, day, dkk, monthName, num, tenantHref, url, LATE, RENT, type Ctx } from "./_ui/ctx";

export const dynamic = "force-dynamic";
export const metadata = { title: "Overview · Rumli" };

/** The start of the day: what needs doing, and what the team is doing. */
export default async function OverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const ctx = ctxFrom(q);
  const { rec, queue, list, contacts, resolutions, rejections, snoozes, comments } = await loadState(ctx.asOf, ctx.me);
  const o = buildOverview({ rec, queue, payments, contacts });
  const items = needsAttention({ rows: list.rows, checkPayments: queue.checkPayments, asOf: ctx.asOf });
  const feed = buildFeed({ rec, payments, contacts, resolutions, rejections, snoozes, comments });
  // Comments a colleague left that are waiting on me come first: a question shouldn't sit unanswered.
  const asked = waitingOn(comments, ctx.me);
  const name = (id: string) => rec.tenants.get(id)?.name ?? id;

  const m = o.thisMonth;
  const collected = m.billed - m.outstanding;
  const prev = o.months.at(-2);
  const pct = (x: number, of: number) => (of ? Math.round((x / of) * 1000) / 10 : 0);
  const streets = new Set([...rec.tenants.values()].map((t) => t.address.replace(/\s+\d.*$/, ""))).size;
  const hour = Number(new Date().toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: "Europe/Copenhagen" }));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const held = list.rows.filter((r) => r.possiblePayment).length;
  const toCheck = queue.checkPayments.length + queue.checkInvoices.length;

  return (
    <Shell ctx={ctx} active="overview" page="/" crumbs={[{ label: "Overview" }]}>
      <PageHead
        title={<>{greeting}, <span className="font-serif font-normal tracking-normal text-accent">{ctx.me}.</span></>}
        sub={`${new Date(`${ctx.asOf}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })} · ${rec.tenants.size} tenants across ${streets} streets`}
      />

      <section aria-label="Key figures" className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
        <Tile label={`${monthName(m.period)} rent collected`} value={<>{num(collected)} <span className="text-lg text-muted">DKK</span></>}>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-ground" aria-hidden>
            <div className="h-full rounded-full bg-accent" style={{ width: `${pct(collected, m.billed)}%` }} />
          </div>
          <div className="mt-1 text-[13px] text-muted">{pct(collected, m.billed).toLocaleString("en-GB")}% of {dkk(m.billed)} invoiced</div>
          <TileLink href={url(ctx, RENT)}>Open rent</TileLink>
        </Tile>
        <Tile label="Late tenants" value={list.summary.late} tone="warn" sub={`${dkk(list.summary.outstanding)} outstanding · ${list.summary.notContacted} not contacted`}>
          <TileLink href={url(ctx, LATE)}>Open late rent</TileLink>
        </Tile>
        <Tile label="Payments to check" value={toCheck} sub={held ? `Might cover ${held} late tenants: check before emailing them` : "Every payment is placed"}>
          {held > 0 && <TileLink href={`${url(ctx, LATE)}#check`}>Check payments</TileLink>}
        </Tile>
        <Tile
          label="Paid within 7 days of the due date"
          value={`${pct(m.within7, m.units)}%`}
          sub={`${monthName(m.period)} so far${prev ? ` · ${monthName(prev.period)}: ${pct(prev.within7, prev.units)}%` : ""}`}
        />
      </section>

      <div className="grid gap-7 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section aria-labelledby="attention-title" className="card">
          <div className="border-b border-line px-5 py-4">
            <h2 id="attention-title" className="text-[17px] font-semibold">Needs your attention</h2>
            <p className="text-[13px] text-muted">Sorted by what&apos;s most likely to cost money</p>
          </div>
          {items.length + asked.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">Nothing needs you right now.</p>
          ) : (
            <ul>
              {asked.map((t) => (
                <AskedRow key={t.root.id} t={t} ctx={ctx} name={name(t.root.tenantId)} />
              ))}
              {items.map((it, i) => (
                <AttentionRow key={i} it={it} ctx={ctx} />
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="feed-title" className="card">
          <div className="border-b border-line px-5 py-4">
            <h2 id="feed-title" className="text-[17px] font-semibold">Team activity</h2>
            <p className="text-[13px] text-muted">Live first, then the latest</p>
          </div>
          <ul>
            <LiveNow />
            {feed.map((f, i) => (
              <FeedRow key={i} f={f} ctx={ctx} name={name} />
            ))}
          </ul>
        </section>
      </div>

      <Chart months={o.months} />

      <Drafting ctx={ctx} q={q} path="/" rows={list.rows} batch={[]} contacts={contacts} checks={queue.checkPayments} />
      <Toasts ctx={ctx} q={q} path="/" contacts={contacts} snoozes={snoozes} name={name} />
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

const ICON: Record<AttentionItem["kind"], { icon: typeof Mail; tint: string }> = {
  payments: { icon: Banknote, tint: "bg-warn text-warn-ink" },
  final: { icon: AlertTriangle, tint: "bg-danger-soft text-danger" },
  reminder: { icon: Sparkles, tint: "bg-ai text-ai-ink" },
  followup: { icon: Mail, tint: "bg-peer text-peer-ink" },
};

function AttentionRow({ it, ctx }: { it: AttentionItem; ctx: Ctx }) {
  const { icon: Icon, tint } = ICON[it.kind];
  const href = it.tenantId ? url(ctx, "/", { draft: it.tenantId }) : `${url(ctx, LATE)}#check`;
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-row px-5 py-4 last:border-0">
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-[10px]", tint)} aria-hidden>
        <Icon className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="font-semibold">{it.title}</div>
        <div className="text-[13px] text-muted">{it.detail}</div>
      </div>
      <Link href={href} scroll={false} className={buttonVariants({ variant: it.kind === "reminder" ? "primary" : "secondary" })}>
        {it.kind !== "payments" && <Sparkles aria-hidden />} {it.action}
      </Link>
    </li>
  );
}

function AskedRow({ t, ctx, name }: { t: Thread; ctx: Ctx; name: string }) {
  const last = t.replies.at(-1) ?? t.root;
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-row px-5 py-4 last:border-0">
      <Avatar name={last.by} size={40} />
      <div className="min-w-0 flex-1">
        <div className="font-semibold">
          {last.by} {t.replies.length ? "replied" : "commented"} on {name}
        </div>
        <div className="line-clamp-1 text-[13px] text-muted">&ldquo;{last.text}&rdquo;</div>
      </div>
      <Link href={`${tenantHref(ctx, t.root.tenantId, { c: t.anchor })}#c-${t.anchor}`} className={buttonVariants({ variant: "secondary" })}>
        <MessageCircle aria-hidden /> Reply
      </Link>
    </li>
  );
}

function ago(at: string) {
  const min = Math.round((Date.now() - Date.parse(at)) / 60_000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.round(min / 60)} h ago`;
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function FeedRow({ f, ctx, name }: { f: FeedItem; ctx: Ctx; name: (id: string) => string }) {
  const who = (by: string) => (by === ctx.me ? "You" : by);
  if (f.kind === "bank") {
    return (
      <li className="flex gap-3 border-b border-row px-5 py-3.5 last:border-0">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ground text-muted" aria-hidden>
          <RefreshCw className="size-4" />
        </span>
        <div className="min-w-0 flex-1 text-sm">
          <div className="flex items-baseline justify-between gap-2">
            <span>
              <b className="font-medium">Bank sync</b> · {f.matched} {f.matched === 1 ? "payment" : "payments"} matched automatically
            </span>
            <span className="shrink-0 text-xs text-muted">{day(f.at)}</span>
          </div>
          {f.toCheck > 0 && <div className="text-[13px] text-warn-ink">{f.toCheck} couldn&apos;t be placed: to check</div>}
        </div>
      </li>
    );
  }
  const b = (s: string) => <b className="font-medium">{s}</b>;
  const text =
    f.kind === "email" ? (
      f.channel === "manual" ? (
        <>logged an email to {b(name(f.tenantId))}</>
      ) : (
        <>sent a {f.tone ? TONE_LABEL[f.tone].toLowerCase() : ""} reminder to {b(name(f.tenantId))}</>
      )
    ) : f.kind === "placed" ? (
      f.tenantId ? (
        <>placed {dkk(f.payment.amount)} on {b(name(f.tenantId))}&apos;s account</>
      ) : (
        <>marked {dkk(f.payment.amount)} as not rent</>
      )
    ) : f.kind === "comment" ? (
      <>
        {f.reply ? "replied" : "commented"} on {b(name(f.tenantId))}: &ldquo;{f.text.length > 60 ? `${f.text.slice(0, 60)}…` : f.text}&rdquo;
      </>
    ) : f.kind === "ruled_out" ? (
      <>ruled out {b(name(f.tenantId))} for {dkk(f.payment.amount)} from {day(f.payment.booked_at)}</>
    ) : (
      <>snoozed {b(name(f.tenantId))}: {f.label.toLowerCase()}</>
    );
  const sub = f.kind === "email" ? (f.channel === "manual" ? "Sent outside Rumli, logged by hand" : "Logged automatically") : null;
  return (
    <li className="flex gap-3 border-b border-row px-5 py-3.5 last:border-0">
      <Avatar name={f.by} size={32} />
      <div className="min-w-0 flex-1 text-sm">
        <div className="flex items-baseline justify-between gap-2">
          <span>
            <b className="font-medium">{who(f.by)}</b> {text}
          </span>
          <span className="shrink-0 text-xs text-muted">{ago(f.at)}</span>
        </div>
        {sub && <div className="text-[13px] text-muted">{sub}</div>}
      </div>
    </li>
  );
}

/**
 * "Rent paid within 7 days of the due date": one bar per month on a full 0–100% axis
 * (so the drop isn't exaggerated), the value above each bar, the running month lighter.
 */
function Chart({ months }: { months: MonthCollection[] }) {
  const data = months.map((m) => ({ period: m.period, units: m.units, v: m.units ? Math.round((m.within7 / m.units) * 100) : 0 }));
  const W = 760, H = 240, padL = 36, padB = 28, padT = 22;
  const bw = (W - padL) / data.length;
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / 100);
  const first = data[0], last = data.at(-1)!;
  const summary = `Share of rent paid within 7 days of the due date, by month: ${data.map((d) => `${monthName(d.period, "short")} ${d.v}%`).join(", ")}. It fell from ${first.v}% in ${monthName(first.period)} to ${last.v}% in ${monthName(last.period)} so far.`;
  return (
    <section aria-labelledby="chart-title" className="card p-5">
      <h2 id="chart-title" className="text-[17px] font-semibold">Rent paid within 7 days of the due date</h2>
      <p className="text-[13px] text-muted">
        Last 12 months, share of the {last.units} monthly invoices. The axis starts at 0%; {monthName(last.period)} is still running.
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="mt-4 w-full">
        {[0, 25, 50, 75, 100].map((g) => (
          <g key={g}>
            <line x1={padL} x2={W} y1={y(g)} y2={y(g)} stroke="var(--row)" />
            <text x={padL - 8} y={y(g) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">{g}%</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = padL + i * bw + 6;
          const w = bw - 12;
          const current = i === data.length - 1;
          const top = y(d.v);
          return (
            <g key={d.period}>
              <title>{`${monthName(d.period)}: ${d.v}% paid within 7 days${current ? " (so far)" : ""}`}</title>
              <rect x={x - 6} y={padT} width={bw} height={H - padT - padB} fill="transparent" />
              {d.v > 0 && (
                <path
                  d={`M${x},${y(0)} V${top + 4} Q${x},${top} ${x + 4},${top} H${x + w - 4} Q${x + w},${top} ${x + w},${top + 4} V${y(0)} Z`}
                  fill="var(--accent)"
                  opacity={current ? 0.35 : 1}
                />
              )}
              <text x={x + w / 2} y={top - 6} textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--ink)">{d.v}%</text>
              <text x={x + w / 2} y={H - 8} textAnchor="middle" fontSize="11" fill={current ? "var(--ink)" : "var(--muted)"} fontWeight={current ? 600 : 400}>
                {current ? `${monthName(d.period, "short")} so far` : monthName(d.period, "short")}
              </text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}

import Link from "next/link";
import { MessageCircle, Sparkles } from "lucide-react";
import { loadState } from "@/server/state";
import type { LateRow } from "@/domain/chase";
import { openCounts } from "@/domain/comments";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { PageHead, RentTabs, Shell, Tile } from "../../_ui/shell";
import { CheckPanel } from "../../_ui/check-panel";
import { ChaseAction, ChaseStatus } from "../../_ui/chase";
import { Drafting, Toasts } from "../../_ui/page-bits";
import { TenantAvatar } from "../../_ui/tenant-avatar";
import { ctxFrom, day, monthName, num, tenantHref, url, LATE, RENT, type Ctx } from "../../_ui/ctx";

export const dynamic = "force-dynamic";
export const metadata = { title: "Late rent · Rumli" };

type Filter = "all" | "new" | "emailed";
type By = "all" | "me" | "peer";

/**
 * Late rent: payments to check first, then who to chase. Everyone sees the same list;
 * the log says who emailed whom, and a live lock says who is writing right now.
 */
export default async function LateRentPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const ctx = ctxFrom(q);
  const { rec, queue, list, contacts, snoozes, comments } = await loadState(ctx.asOf, ctx.me);
  const talk = openCounts(comments).byTenant;
  const filter: Filter = (["new", "emailed"] as const).find((f) => f === q.f) ?? "all";
  const by: By = filter === "emailed" ? ((["me", "peer"] as const).find((b) => b === q.by) ?? "all") : "all";
  const view = { f: filter === "all" ? undefined : filter, by: by === "all" ? undefined : by };
  const here = url(ctx, LATE, { ...view, draft: q.draft, n: q.n, skip: q.skip });
  const name = (id: string) => rec.tenants.get(id)?.name ?? id;

  const match: Record<Filter, (r: LateRow) => boolean> = {
    all: () => true,
    new: (r) => !r.last && r.state !== "snoozed",
    emailed: (r) => !!r.last,
  };
  const byWho: Record<By, (r: LateRow) => boolean> = {
    all: () => true,
    me: (r) => r.last?.by === ctx.me,
    peer: (r) => r.last?.by === ctx.colleague,
  };
  const shown = list.rows.filter((r) => match[filter](r) && byWho[by](r));
  const count = (f: Filter) => list.rows.filter(match[f]).length;
  const countBy = (b: By) => list.rows.filter((r) => match.emailed(r) && byWho[b](r)).length;
  const seg = (on: boolean) =>
    cn("min-h-10 rounded-[9px] px-3 text-sm whitespace-nowrap", on ? "bg-surface font-semibold text-ink shadow-[0_0_0_1px_var(--line)]" : "text-muted hover:text-ink");

  const due = rec.ledgers.flatMap((l) => l.months).map((m) => m.invoice).filter((i) => i.due_at <= ctx.asOf).sort((a, b) => b.due_at.localeCompare(a.due_at))[0];
  const toCheck = queue.checkPayments.length + queue.checkInvoices.length;

  // Batch drafting: who's skipped, and why, said out loud.
  const held = list.rows.filter((r) => r.state === "not_contacted" && r.possiblePayment);
  const locked = list.rows.filter((r) => r.state === "locked");
  const skips = [
    held.length && (held.length <= 3 ? held.map((r) => `${first(r)} (payment to check)`).join(", ") : `${held.length} tenants with a payment to check`),
    ...locked.map((r) => `${first(r)} (${r.lock!.by} is writing)`),
  ].filter(Boolean);

  return (
    <Shell
      ctx={ctx}
      active="rent"
      page={LATE}
      crumbs={[{ label: "Overview", href: url(ctx, "/") }, { label: "Rent", href: url(ctx, RENT) }, { label: "Late rent" }]}
    >
      <RentTabs ctx={ctx} on="late" late={list.summary.late} />
      <PageHead
        title="Late rent"
        sub={
          <>
            {due ? `${monthName(due.period)} invoices were due on ${day(due.due_at)}. ` : ""}Bank feed synced {day(ctx.asOf, true)} (the latest booking in the
            data).
          </>
        }
        aside={
          <div className="flex max-w-xs flex-col items-end gap-1.5 text-right">
            {list.batch.length > 0 ? (
              <>
                <Link
                  href={url(ctx, LATE, { ...view, draft: "batch", n: String(list.batch.length) })}
                  scroll={false}
                  className={buttonVariants({ variant: "primary" })}
                >
                  <Sparkles aria-hidden /> Draft reminders for {list.batch.length} {list.batch.length === 1 ? "tenant" : "tenants"}
                </Link>
                {skips.length > 0 && <p className="text-[13px] text-muted">Skips {skips.join(", ")}.</p>}
              </>
            ) : (
              <p className="text-sm text-muted">Nobody left to draft for right now.</p>
            )}
          </div>
        }
      />

      <section aria-label="Summary" className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        <Tile label="Late tenants" value={list.summary.late} />
        <Tile label="Outstanding" value={<>{num(list.summary.outstanding)} <span className="text-lg text-muted">DKK</span></>} />
        <Tile label="Not contacted yet" value={list.summary.notContacted} tone={list.summary.notContacted ? "warn" : undefined} />
        <Tile label="Payments to check" value={toCheck} sub={toCheck ? `Might cover ${list.rows.filter((r) => r.possiblePayment).length} late tenants` : "All placed"} />
      </section>

      <CheckPanel ctx={ctx} here={here} payments={queue.checkPayments} invoices={queue.checkInvoices} />

      <section aria-labelledby="chase-title" className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <h2 id="chase-title" className="text-[17px] font-semibold">Who to chase</h2>
          <form method="get" action={LATE} className="flex flex-wrap gap-1 rounded-[12px] bg-ground p-1" aria-label="Filter">
            {ctx.params.as && <input type="hidden" name="as" value={ctx.params.as} />}
            {ctx.params.asOf && <input type="hidden" name="asOf" value={ctx.params.asOf} />}
            {(
              [
                ["all", "All late"],
                ["new", "Not contacted"],
                ["emailed", "Emailed"],
              ] as const
            ).map(([f, label]) => (
              <button key={f} name="f" value={f === "all" ? "" : f} aria-pressed={filter === f} className={seg(filter === f)}>
                {label} <span className="tabular-nums opacity-70">{count(f)}</span>
              </button>
            ))}
          </form>
        </div>
        {filter === "emailed" && (
          <form method="get" action={LATE} className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-2.5" aria-label="Emailed by">
            {ctx.params.as && <input type="hidden" name="as" value={ctx.params.as} />}
            {ctx.params.asOf && <input type="hidden" name="asOf" value={ctx.params.asOf} />}
            <input type="hidden" name="f" value="emailed" />
            <span className="text-[13px] text-muted">Last emailed by</span>
            <div className="flex flex-wrap gap-1 rounded-[12px] bg-ground p-1">
              {(
                [
                  ["all", "Anyone"],
                  ["me", "Me"],
                  ["peer", ctx.colleague],
                ] as const
              ).map(([b, label]) => (
                <button key={b} name="by" value={b === "all" ? "" : b} aria-pressed={by === b} className={seg(by === b)}>
                  {label} <span className="tabular-nums opacity-70">{countBy(b)}</span>
                </button>
              ))}
            </div>
          </form>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <caption className="sr-only">Late tenants, what they owe, and where the chasing stands</caption>
            <thead className="text-[13px] text-muted">
              <tr className="border-b border-line">
                <th scope="col" className="px-5 py-3 font-medium">Tenant</th>
                <th scope="col" className="px-3 py-3 text-right font-medium">Owed</th>
                <th scope="col" className="px-3 py-3 text-right font-medium">Late</th>
                <th scope="col" className="px-3 py-3 font-medium">Chasing</th>
                <th scope="col" className="px-5 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-muted">Nobody in this view.</td>
                </tr>
              )}
              {shown.map((r) => (
                <Row key={r.ledger.tenant.id} r={r} ctx={ctx} here={here} view={view} talk={talk.get(r.ledger.tenant.id) ?? 0} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Drafting ctx={ctx} q={q} path={LATE} rows={list.rows} batch={list.batch} contacts={contacts} checks={queue.checkPayments} />
      <Toasts ctx={ctx} q={q} path={LATE} contacts={contacts} snoozes={snoozes} name={name} />
    </Shell>
  );
}

const first = (r: LateRow) => r.ledger.tenant.name.split(" ")[0];

function Row({ r, ctx, here, view, talk }: { r: LateRow; ctx: Ctx; here: string; view: { f?: string; by?: string }; talk: number }) {
  const l = r.ledger;
  const open = l.open;
  const owedLine =
    open.length === 1
      ? l.partlyPaid
        ? `Paid ${num(open[0].invoice.amount - open[0].remaining)} of ${num(open[0].invoice.amount)}`
        : `${monthName(open[0].invoice.period, "short")} invoice`
      : open.length <= 3
        ? `${open.map((o) => monthName(o.invoice.period, "short")).join(" + ")} invoices`
        : `${open.length} invoices since ${monthName(open[0].invoice.period, "short")}`;
  return (
    <tr className="border-b border-row align-top last:border-0">
      <th scope="row" className="px-5 py-4 font-normal">
        <div className="flex gap-3">
          <TenantAvatar id={l.tenant.id} name={l.tenant.name} size={36} />
          <div className="min-w-0">
            <Link href={tenantHref(ctx, l.tenant.id)} className="font-semibold text-ink underline-offset-2 hover:underline">
              {l.tenant.name}
            </Link>
            {talk > 0 && (
              <Link
                href={`${tenantHref(ctx, l.tenant.id)}#comments`}
                className="ml-2 inline-flex items-center gap-1 rounded-full bg-ai px-2 py-0.5 align-[1px] text-[12px] font-medium text-ai-ink hover:underline"
              >
                <MessageCircle className="size-3.5" aria-hidden /> {talk} open {talk === 1 ? "comment" : "comments"}
              </Link>
            )}
            <div className="text-[13px] text-muted">{l.tenant.address}</div>
            {r.possiblePayment && (
              <a href="#check" className="mt-1 inline-block rounded-md bg-warn px-1.5 py-0.5 text-[13px] text-warn-ink hover:underline">
                Possible payment found. Check above first.
              </a>
            )}
          </div>
        </div>
      </th>
      <td className="px-3 py-4 text-right">
        <div className="display text-[15px]">{num(l.overdue)} DKK</div>
        <div className="text-[13px] text-muted">{owedLine}</div>
      </td>
      <td className={cn("px-3 py-4 text-right tabular-nums whitespace-nowrap", l.daysOverdue > 30 && "font-semibold text-danger")}>
        {l.daysOverdue} days
      </td>
      <td className="px-3 py-4">
        <ChaseStatus row={r} ctx={ctx} />
      </td>
      <td className="px-5 py-4">
        <ChaseAction row={r} ctx={ctx} here={here} draftHref={url(ctx, LATE, { ...view, draft: l.tenant.id })} />
      </td>
    </tr>
  );
}

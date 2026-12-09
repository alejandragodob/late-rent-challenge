import { notFound } from "next/navigation";
import { invoices, loadState, payments } from "@/server/state";
import { TONE_LABEL } from "@/domain/draft";
import { statement } from "@/domain/tenant";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { isAnchor, type Anchor } from "@/domain/comments";
import { CommentPin, CommentsCard, ThreadBox, type CommentCtx } from "../../../_ui/comments";
import { Shell } from "../../../_ui/shell";
import { ChaseAction, ChaseStatus, Chip, Ret } from "../../../_ui/chase";
import { snooze } from "../../../actions";
import { buttonVariants } from "@/components/ui/button";
import { addDays } from "@/domain/ledger";
import { PaymentList } from "../../../_ui/check-panel";
import { Drafting, Toasts } from "../../../_ui/page-bits";
import { TenantAvatar } from "../../../_ui/tenant-avatar";
import { ctxFrom, day, dkk, monthName, num, tenantEmail, url, LATE, RENT } from "../../../_ui/ctx";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await props.params;
  const name = invoices.find((i) => i.tenant_id === tenantId)?.tenant;
  return { title: `${name ?? "Tenant"} · Rumli` };
}

const METHOD = {
  invoice_ref: "matched by invoice no.",
  name: "matched by name",
  name_balance: "matched by name and balance",
  manual: "placed by the team",
};
const ordinal = (n: number) =>
  `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

/** One tenant: what they owe and why, every email, and comments pinned to any of it. */
export default async function TenantPage(props: { params: Promise<{ tenantId: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const [{ tenantId }, q] = await Promise.all([props.params, props.searchParams]);
  const ctx = ctxFrom(q);
  const { rec, queue, list, contacts, snoozes, comments } = await loadState(ctx.asOf, ctx.me);
  const l = rec.ledgers.find((x) => x.tenant.id === tenantId);
  if (!l) notFound();
  const t = l.tenant;
  const firstName = t.name.split(" ")[0];
  const path = `${LATE}/${t.id}`;
  const openPin = isAnchor(q.c) ? q.c : null;
  const here = url(ctx, path, { draft: q.draft, c: openPin ?? undefined });
  const row = list.rows.find((r) => r.ledger.tenant.id === t.id);
  const checks = queue.checkPayments.filter((c) => c.suggestions.some((s) => s.tenant.id === t.id));

  const ledgerRows = statement(rec, payments, t.id);
  const notCounted = rec.duplicateChecks.filter((c) => c.invoice.tenant_id === t.id && c.verdict !== "real");

  const log = contacts
    .filter((c) => c.tenantId === t.id && c.on <= ctx.asOf)
    .sort((a, b) => a.on.localeCompare(b.on) || (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
  const who = (by: string) => (by === ctx.me ? "You" : by);

  // Comments, pinned to what they're about (Figma-style).
  const cc: CommentCtx = {
    ctx,
    path,
    tenantId: t.id,
    open: openPin,
    threads: comments.filter((x) => x.root.tenantId === t.id),
  };
  const label = (a: Anchor): string => {
    const [kind, id] = a.split(/:(.*)/);
    if (kind === "invoice") {
      const inv = l.months.find((m) => m.invoice.id === id)?.invoice;
      return inv ? `Rent ${monthName(inv.period)} · ${inv.id}` : id;
    }
    if (kind === "payment") {
      const p = payments.find((x) => x.id === id);
      return p ? `${dkk(p.amount)} paid ${day(p.booked_at)}` : "a payment";
    }
    if (kind === "email") {
      const c = contacts.find((x) => String(x.id) === id);
      return c ? `${who(c.by) === "You" ? "your" : `${c.by}'s`} email of ${day(c.on)}` : "an email";
    }
    return firstName;
  };

  return (
    <Shell
      ctx={ctx}
      active="rent"
      page={path}
      tenant={{ id: t.id, name: t.name }}
      crumbs={[
        { label: "Overview", href: url(ctx, "/") },
        { label: "Rent", href: url(ctx, RENT) },
        { label: "Late rent", href: url(ctx, LATE) },
        { label: t.name },
      ]}
    >
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="flex min-w-0 items-center gap-4">
          <TenantAvatar id={t.id} name={t.name} size={64} />
          <div className="min-w-0">
            <h1 className="display text-[36px] leading-tight sm:text-[40px]">{t.name}</h1>
            <p className="mt-1 text-[15px] text-muted">
              {t.address} · rent {dkk(t.rent)} a month · {tenantEmail(t.name)}
            </p>
          </div>
        </div>
        <dl className="flex gap-8">
          <div>
            <dt className="text-[13px] text-muted">Owed</dt>
            <dd className="display text-[30px]">
              {num(l.overdue)} <span className="text-lg text-muted">DKK</span>
            </dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">Oldest unpaid</dt>
            <dd className={cn("display text-[30px]", l.daysOverdue > 30 && "text-danger")}>{l.overdue > 0 ? `${l.daysOverdue} days` : "–"}</dd>
          </div>
        </dl>
      </div>

      <section aria-label="Chasing" className="card flex flex-wrap items-center justify-between gap-4 p-5">
        {row ? <ChaseStatus row={row} ctx={ctx} /> : <Chip tone="ok">Paid up</Chip>}
        {row && <ChaseAction row={row} ctx={ctx} here={here} draftHref={url(ctx, path, { draft: t.id })} />}
        {row && row.state !== "snoozed" && row.state !== "locked" && (
          <form action={snooze} className="flex w-full flex-wrap items-center gap-2 border-t border-row pt-3 text-sm">
            <Ret here={here} />
            <input type="hidden" name="tenantId" value={t.id} />
            <input type="hidden" name="reason" value="promise" />
            <label htmlFor="pause-until" className="text-muted">
              {firstName} promised to pay? Pause chasing until
            </label>
            <input id="pause-until" type="date" name="until" required min={ctx.asOf} defaultValue={addDays(ctx.asOf, 7)} className="min-h-11 rounded-[10px] border border-line bg-surface px-3" />
            <button className={buttonVariants({ variant: "secondary", size: "sm" })}>Pause</button>
          </form>
        )}
      </section>

      {checks.length > 0 && (
        <section aria-labelledby="pp-title" className="rounded-[12px] border border-warn-line bg-warn-panel p-5 text-warn-text">
          <h2 id="pp-title" className="text-[17px] font-semibold text-ink">
            Check before emailing {firstName}: {checks.length === 1 ? "a payment" : `${checks.length} payments`} might be theirs
          </h2>
          <div className="mt-4">
            <PaymentList checks={checks} ctx={ctx} here={here} />
          </div>
        </section>
      )}

      <div className="grid gap-7 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section aria-labelledby="ledger-title" className="card overflow-hidden">
          <h2 id="ledger-title" className="border-b border-line px-5 py-4 text-[17px] font-semibold">
            Invoices and payments
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-[13px] text-muted">
                <tr className="border-b border-line text-left">
                  <th scope="col" className="px-5 py-2.5 font-medium">
                    Date
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    What
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    Invoiced
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    Paid
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    Balance
                  </th>
                  <th scope="col" className="w-14 pr-3">
                    <span className="sr-only">Comments</span>
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {ledgerRows.map((e, i) => {
                  const last = i === ledgerRows.length - 1;
                  const anchor: Anchor = e.kind === "invoice" ? `invoice:${e.invoice.id}` : `payment:${e.payment.id}`;
                  const open = openPin === anchor;
                  return [
                    <tr key={anchor} className={cn("group border-b border-row hover:bg-ground/60", open && "bg-ai")}>
                      <td className="px-5 py-2.5 whitespace-nowrap text-muted">{day(e.date, e.date.slice(0, 4) !== ctx.asOf.slice(0, 4))}</td>
                      <td className="px-3 py-2.5">
                        {e.kind === "invoice" ? (
                          <>
                            Rent {monthName(e.invoice.period)} <span className="text-muted">· {e.invoice.id}</span>
                          </>
                        ) : (
                          <>
                            Bank transfer{" "}
                            {e.payment.reference ? (
                              <code className="rounded bg-ground px-1 font-mono text-[13px]">&ldquo;{e.payment.reference}&rdquo;</code>
                            ) : (
                              <span className="text-muted italic">no reference</span>
                            )}
                            <span className="block text-[13px] text-muted">{METHOD[e.method]}</span>
                          </>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right">{e.kind === "invoice" ? num(e.invoice.amount) : ""}</td>
                      <td className="px-3 py-2.5 text-right text-ok-ink">{e.kind === "payment" ? num(e.payment.amount) : ""}</td>
                      <td className={cn("px-3 py-2.5 text-right", last && "font-bold")}>{e.balance < 0 ? `−${num(-e.balance)}` : num(e.balance)}</td>
                      <td className="pr-3 text-right">
                        <CommentPin c={cc} anchor={anchor} what={label(anchor)} />
                      </td>
                    </tr>,
                    open && (
                      <tr key={`${anchor}-thread`} className="border-b border-row bg-ai">
                        <td colSpan={6} className="px-4 pb-4">
                          <ThreadBox c={cc} anchor={anchor} what={label(anchor)} here={here} />
                        </td>
                      </tr>
                    ),
                  ];
                })}
              </tbody>
            </table>
          </div>
          {notCounted.length > 0 && (
            <p className="border-t border-line px-5 py-3 text-[13px] text-muted">
              Not counted:{" "}
              {notCounted.map((c) => `${c.invoice.id} (${c.verdict === "duplicate" ? "a copy" : "waiting for a check"} of ${c.original.id})`).join(", ")}.
            </p>
          )}
        </section>

        <div className="flex flex-col gap-7">
          <section aria-labelledby="log-title" className="card">
            <h2 id="log-title" className="border-b border-line px-5 py-4 text-[17px] font-semibold">
              Chasing log
            </h2>
            {log.length === 0 ? (
              <p className="px-5 py-5 text-sm text-muted">Nobody has emailed {firstName} yet.</p>
            ) : (
              <ol className="divide-y divide-row">
                {[...log].reverse().map((c, i) => {
                  const anchor: Anchor | null = c.id != null ? `email:${c.id}` : null;
                  return (
                    <li key={c.id ?? i} className={cn("group px-5 py-4", anchor && openPin === anchor && "bg-ai")}>
                      <div className="flex gap-3">
                        <Avatar name={c.by} size={32} />
                        <div className="min-w-0 flex-1 text-sm">
                          <div>
                            <b className="font-semibold">{who(c.by)}</b> {c.channel === "manual" ? "logged an email" : "emailed"} · {ordinal(log.length - i)}{" "}
                            reminder
                            {c.tone ? ` (${TONE_LABEL[c.tone].toLowerCase()})` : ""}
                          </div>
                          <div className="text-[13px] text-muted">
                            {day(c.on, true)} · {c.channel === "manual" ? "sent outside Rumli, logged by hand" : "sent from Rumli, logged automatically"}
                          </div>
                          {c.note && (
                            <details className="mt-1.5">
                              <summary className="inline-flex min-h-11 cursor-pointer items-center text-[13px] font-medium text-accent">
                                {c.subject ? `“${c.subject}”` : "Show the message"}
                              </summary>
                              <p className="mt-1 rounded-[10px] bg-ground p-3 text-[13px] leading-relaxed whitespace-pre-line">{c.note}</p>
                            </details>
                          )}
                        </div>
                        {anchor && <CommentPin c={cc} anchor={anchor} what={label(anchor)} />}
                      </div>
                      {anchor && openPin === anchor && (
                        <div className="mt-3">
                          <ThreadBox c={cc} anchor={anchor} what={label(anchor)} here={here} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {openPin === "tenant" && <ThreadBox c={cc} anchor="tenant" what={firstName} here={here} />}
          <CommentsCard c={cc} label={label} first={firstName} />
        </div>
      </div>

      <Drafting ctx={ctx} q={q} path={path} rows={list.rows} batch={[]} contacts={contacts} checks={queue.checkPayments} />
      <Toasts ctx={ctx} q={q} path={path} contacts={contacts} snoozes={snoozes} name={(id) => rec.tenants.get(id)?.name ?? id} />
    </Shell>
  );
}

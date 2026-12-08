import { loadContacts, loadQueue, ME, payments, resolveAsOf } from "@/server/state";
import { tenantDetail } from "@/domain/tenant";
import type { ChaseRow } from "@/domain/queue";
import { FILTERS, type Filter, type Nav, type View } from "./_components/nav";
import { Sidebar } from "./_components/sidebar";
import { ReviewList, type Group, type ListItem } from "./_components/item-list";
import { TenantPanel } from "./_components/tenant-panel";
import { PaymentPanel, InvoicePanel } from "./_components/payment-panel";
import { OverviewScreen } from "./_components/overview";
import { Notice } from "./_components/notice";
import { AppRail, TopBar } from "./_components/app-frame";
import { kr, fmtDate } from "@/lib/utils";
import { daysBetween } from "@/domain/ledger";
import { buildOverview } from "@/domain/overview";
import { holdAdvice } from "@/domain/advice";

export const dynamic = "force-dynamic";

/**
 * Rent, in two screens. Overview: how collection is going and what needs a person.
 * Needs review: the tenants who need something, grouped by what. Sarah and Jonas see the
 * same thing; who wrote to whom is on each tenant. No "who are you" mode.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const asOf = resolveAsOf(q.asOf);

  const [{ rec, queue, owners }, contacts] = await Promise.all([loadQueue(asOf), loadContacts()]);

  // Needs review, tenant first: one row per tenant, in the group of what they need.
  const byOwed = <T,>(xs: T[], owed: (x: T) => number) => [...xs].sort((a, b) => owed(b) - owed(a));
  const groups: Group[] = [
    {
      id: "check",
      filter: "check",
      title: "Check before writing",
      hint: FILTERS[0].hint,
      items: [
        ...queue.checkInvoices.map(({ invoice, original }) => ({
          key: `i:${invoice.id}`,
          select: { invoice: invoice.id },
          who: { id: invoice.tenant_id, name: invoice.tenant },
          title: invoice.tenant,
          amount: kr(invoice.amount),
          lines: [`Two invoices for ${invoice.period}: is ${invoice.id} a copy of ${original.id}?`],
          tone: "warn" as const,
        })),
        ...byOwed(queue.onHold, (l) => l.overdue).map((l) => {
          const a = holdAdvice(l, queue.checkPayments);
          const p = (a.likely ?? a.reads[0]).payment;
          return {
            key: `t:${l.tenant.id}`,
            select: { tenant: l.tenant.id },
            who: { id: l.tenant.id, name: l.tenant.name },
            title: l.tenant.name,
            amount: kr(l.overdue),
            lines: [
              a.likely
                ? `Probably paid ${kr(p.amount)} on ${fmtDate(p.booked_at)}`
                : `Might have paid ${kr(p.amount)} on ${fmtDate(p.booked_at)}${l.possiblePayments.length > 1 ? ` (+${l.possiblePayments.length - 1})` : ""}`,
            ],
            tone: "hold" as const,
          };
        }),
      ],
    },
    {
      id: "unplaced",
      filter: "check",
      title: "Money we couldn't place",
      hint: "Bank payments with no usable reference",
      items: queue.checkPayments.map(({ payment, suggestions }) => ({
        key: `p:${payment.id}`,
        select: { payment: payment.id },
        who: null,
        title: payment.reference ? `“${payment.reference}”` : "No reference",
        amount: kr(payment.amount),
        lines: [`${fmtDate(payment.booked_at)} · could be ${suggestions.length} tenant${suggestions.length === 1 ? "" : "s"}`],
        tone: "warn" as const,
      })),
    },
    { id: "remind", filter: "remind", title: "Send a first reminder", hint: FILTERS[1].hint,
      items: byOwed(queue.firstReminder, (r) => r.ledger.daysOverdue).map(chaseItem) },
    {
      id: "follow", filter: "follow", title: "Follow up", hint: FILTERS[2].hint,
      items: queue.followUp.map((r) => ({
        ...chaseItem(r),
        lines: [`${r.contacts[0].by === ME ? "You" : r.contacts[0].by} wrote ${ago(r.contacts[0].on, asOf)} · ${r.ledger.daysOverdue} days late`],
      })),
    },
    {
      id: "waiting", filter: "waiting", title: "Waiting for them", hint: FILTERS[3].hint,
      items: queue.waiting.map((r) => ({
        ...chaseItem(r),
        lines: [`${r.contacts[0].by === ME ? "You" : r.contacts[0].by} wrote ${ago(r.contacts[0].on, asOf)} · back ${fmtDate(r.nextOn!)}`],
      })),
    },
  ];

  // Needs review is your own tenants. Unplaced payments are shared work, so they're in it too.
  const mine = (i: ListItem) => !i.who || owners.get(i.who.id) === ME;
  const shown = groups.map((g) => ({ ...g, items: g.items.filter(mine) }));

  // Counts are tenants: unplaced payments belong to the tenants they might be from.
  const countsFor = (gs: Group[]) => {
    const n = (f: Exclude<Filter, "all">) =>
      gs.filter((g) => g.filter === f && g.id !== "unplaced").reduce((k, g) => k + g.items.length, 0);
    const c = { check: n("check"), remind: n("remind"), follow: n("follow"), waiting: n("waiting") };
    return { all: c.check + c.remind + c.follow + c.waiting, ...c } as Record<Filter, number>;
  };

  const view: View = q.view === "tenants" ? "tenants" : q.view === "review" || q.t || q.p || q.i ? "review" : "overview";
  const filter: Filter = view === "review" ? (FILTERS.find((f) => f.id === q.f)?.id ?? "all") : "all";
  const allCounts = countsFor(shown);

  // My tenants: everyone you look after, by how they stand today.
  const stage = new Map<string, "check" | "remind" | "follow" | "waiting" | "grace">();
  for (const l of queue.onHold) stage.set(l.tenant.id, "check");
  for (const r of queue.firstReminder) stage.set(r.ledger.tenant.id, "remind");
  for (const r of queue.followUp) stage.set(r.ledger.tenant.id, "follow");
  for (const r of queue.waiting) stage.set(r.ledger.tenant.id, "waiting");
  for (const l of queue.withinGrace) stage.set(l.tenant.id, "grace");
  const myLedgers = rec.ledgers.filter((l) => owners.get(l.tenant.id) === ME);
  const tenantItem = (l: (typeof myLedgers)[number]): ListItem => {
    const st = stage.get(l.tenant.id);
    const line = {
      check: "Might have paid: check a payment first",
      remind: `Send a first reminder · ${l.daysOverdue} days late`,
      follow: `Follow up · ${l.daysOverdue} days late`,
      waiting: `Waiting for them · ${l.daysOverdue} days late`,
      grace: `${l.daysOverdue} days late, in the grace period`,
    };
    return {
      key: `t:${l.tenant.id}`,
      select: { tenant: l.tenant.id },
      who: { id: l.tenant.id, name: l.tenant.name },
      title: l.tenant.name,
      amount: l.overdue > 0 ? kr(l.overdue) : "Paid",
      lines: [st ? line[st] : l.history.late === 0 ? "Always on time" : `Paid up · late ${l.history.late} of ${l.history.of} months`],
      tone: st === "check" ? "hold" : st === "remind" || st === "follow" ? (l.daysOverdue > 30 ? "late" : "warn") : st ? "warn" : "ok",
    };
  };
  const byName = (a: ListItem, b: ListItem) => a.title.localeCompare(b.title);
  const tenantGroups: Group[] = [
    { id: "attention", title: "Needs attention", items: myLedgers.filter((l) => ["check", "remind", "follow"].includes(stage.get(l.tenant.id) ?? "")).sort((a, b) => b.overdue - a.overdue).map(tenantItem) },
    { id: "waiting", title: "Waiting for them", items: myLedgers.filter((l) => stage.get(l.tenant.id) === "waiting").map(tenantItem).sort(byName) },
    { id: "grace", title: "A few days late", items: myLedgers.filter((l) => stage.get(l.tenant.id) === "grace").map(tenantItem).sort(byName) },
    { id: "ok", title: "Paid up", items: myLedgers.filter((l) => !stage.has(l.tenant.id)).map(tenantItem).sort(byName) },
  ];
  const listGroups = view === "tenants" ? tenantGroups : shown;

  // Inbox behaviour: if nothing valid is selected, open the first row of the list.
  let sel: Pick<Nav, "tenant" | "payment" | "invoice"> = { tenant: q.t, payment: q.p, invoice: q.i };
  if (view !== "overview" && !sel.tenant && !sel.payment && !sel.invoice) {
    const first = listGroups.find((g) => (filter === "all" || g.filter === filter) && g.items.length > 0)?.items[0];
    if (first) sel = first.select;
  }
  const nav: Nav = { view, filter, asOf: q.asOf, ...(view !== "overview" ? sel : {}) };

  const chasing = [...queue.firstReminder, ...queue.followUp, ...queue.waiting];
  const detail = nav.tenant ? tenantDetail(rec, payments, contacts, nav.tenant) : null;
  const row = nav.tenant ? chasing.find((r) => r.ledger.tenant.id === nav.tenant) : undefined;
  const check = nav.payment ? queue.checkPayments.find((c) => c.payment.id === nav.payment) : undefined;
  const dup = nav.invoice
    ? [...queue.checkInvoices, ...queue.settledInvoices].find((c) => c.invoice.id === nav.invoice)
    : undefined;
  const notice = q.notice && <Notice text={q.notice} tone={q.tone === "bad" ? "bad" : "ok"} />;

  return (
    <div className="flex h-screen overflow-hidden">
      <AppRail />
      <Sidebar nav={nav} tenants={myLedgers.length} attention={allCounts.all} asOf={asOf} />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar asOf={asOf} me={ME} page={{ overview: "Overview", tenants: "My tenants", review: "Needs attention" }[view]} />
        {view === "overview" ? (
          <main className="relative flex-1 overflow-y-auto pr-6">
            {notice}
            <OverviewScreen
              o={buildOverview({ rec, queue, payments, contacts })}
              nav={nav}
              settled={queue.settledInvoices}
              mine={allCounts}
            />
          </main>
        ) : (
          <div className="flex min-h-0 flex-1 gap-3">
            {view === "tenants" ? (
              <ReviewList
                nav={nav}
                groups={tenantGroups}
                title="My tenants"
                subtitle={`${myLedgers.length} tenants you look after`}
              />
            ) : (
              <ReviewList
                nav={nav}
                groups={shown}
                counts={allCounts}
                title="Needs attention"
                subtitle={`${allCounts.all} of your tenants need something`}
              />
            )}
            <main className="relative flex-1 overflow-y-auto">
              {notice}
              {detail ? (
                <TenantPanel
                  detail={detail}
                  row={row}
                  waiting={!!row && queue.waiting.includes(row)}
                  nav={nav}
                  me={ME}
                  owner={owners.get(detail.ledger.tenant.id) ?? null}
                  advice={detail.ledger.status === "needs_check" ? holdAdvice(detail.ledger, queue.checkPayments) : null}
                  asOf={asOf}
                />
              ) : check ? (
                <PaymentPanel check={check} nav={nav} />
              ) : dup ? (
                <InvoicePanel check={dup} nav={nav} />
              ) : (
                <div className="grid h-full place-items-center text-sm text-muted-foreground">Nothing here. Nice.</div>
              )}
            </main>
          </div>
        )}
      </div>
    </div>
  );
}

function chaseItem(r: ChaseRow): ListItem {
  const l = r.ledger;
  return {
    key: `t:${l.tenant.id}`,
    select: { tenant: l.tenant.id },
    who: { id: l.tenant.id, name: l.tenant.name },
    title: l.tenant.name,
    amount: kr(l.overdue),
    lines: [`${l.daysOverdue} days late · late ${l.history.late} of ${l.history.of} months`],
    tone: l.daysOverdue > 30 ? "late" : "warn",
  };
}

function ago(on: string, asOf: string) {
  const d = daysBetween(on, asOf);
  return d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
}

import { cookies } from "next/headers";
import { loadContacts, loadQueue, payments, resolveAsOf, TEAM } from "@/server/state";
import { tenantDetail } from "@/domain/tenant";
import type { ChaseRow } from "@/domain/queue";
import { SECTIONS, type Nav, type Section, type View } from "./_components/nav";
import { Sidebar } from "./_components/sidebar";
import { ItemList, type ListItem } from "./_components/item-list";
import { TenantPanel } from "./_components/tenant-panel";
import { PaymentPanel, InvoicePanel } from "./_components/payment-panel";
import { Notice } from "./_components/notice";
import { kr, fmtDate } from "@/lib/utils";
import { daysBetween } from "@/domain/ledger";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const asOf = resolveAsOf(q.asOf);
  const cookieUser = (await cookies()).get("user")?.value;
  const user = TEAM.find((t) => t === cookieUser) ?? null;

  const [{ rec, queue }, contacts] = await Promise.all([loadQueue(asOf), loadContacts()]);

  // "My day" = my tenants + tenants nobody owns yet. Checks and holds are shared work.
  const view: View = user && q.view !== "team" ? "mine" : "team";
  const mine = (r: ChaseRow) => view === "team" || !r.owner || r.owner === user;

  const items: Record<Section, ListItem[]> = {
    check: [
      ...queue.checkInvoices.map(({ invoice, duplicateOf }) => ({
        key: `i:${invoice.id}`,
        select: { invoice: invoice.id },
        title: `Possible duplicate invoice`,
        amount: kr(invoice.amount),
        lines: [`${invoice.tenant} · ${invoice.period}, same as ${duplicateOf.id}`],
        tone: "warn" as const,
      })),
      ...queue.checkPayments.map(({ payment, suggestions }) => ({
        key: `p:${payment.id}`,
        select: { payment: payment.id },
        title: payment.reference ? `“${payment.reference}”` : "No reference",
        amount: kr(payment.amount),
        lines: [
          `${fmtDate(payment.booked_at)} · ${suggestions.length} possible tenant${suggestions.length === 1 ? "" : "s"}`,
        ],
        tone: "warn" as const,
      })),
    ],
    remind: queue.firstReminder.filter(mine).map((r) => chaseItem(r, user)),
    follow: queue.followUp.filter(mine).map((r) => chaseItem(r, user)),
    waiting: queue.waiting.filter(mine).map((r) => ({
      ...chaseItem(r, user),
      lines: [`${r.contacts[0].by} wrote ${ago(r.contacts[0].on, asOf)}`, `Back in the queue ${fmtDate(r.nextOn!)}`],
    })),
    hold: queue.onHold.map((l) => {
      const p = l.possiblePayments[0].payment;
      return {
        key: `t:${l.tenant.id}`,
        select: { tenant: l.tenant.id },
        title: l.tenant.name,
        amount: kr(l.overdue),
        lines: [
          `Might have paid: ${kr(p.amount)} on ${fmtDate(p.booked_at)}${l.possiblePayments.length > 1 ? ` (+${l.possiblePayments.length - 1})` : ""}`,
        ],
        tone: "hold" as const,
      };
    }),
  };

  const requested = SECTIONS.find((s) => s.id === q.section)?.id;
  const section: Section = requested ?? SECTIONS.find((s) => items[s.id].length > 0)?.id ?? "remind";
  const list = items[section];

  // Inbox behaviour: if nothing valid is selected, open the first item.
  let sel: Pick<Nav, "tenant" | "payment" | "invoice"> = { tenant: q.t, payment: q.p, invoice: q.i };
  if (!sel.tenant && !sel.payment && !sel.invoice && list[0]) sel = list[0].select;
  const nav: Nav = { view, section, asOf: q.asOf, ...sel };

  const counts = Object.fromEntries(SECTIONS.map((s) => [s.id, items[s.id].length])) as Record<Section, number>;
  const detail = sel.tenant ? tenantDetail(rec, payments, contacts, sel.tenant) : null;
  const row = sel.tenant
    ? [...queue.firstReminder, ...queue.followUp, ...queue.waiting].find((r) => r.ledger.tenant.id === sel.tenant)
    : undefined;
  const check = sel.payment ? queue.checkPayments.find((c) => c.payment.id === sel.payment) : undefined;
  const dup = sel.invoice ? queue.checkInvoices.find((c) => c.invoice.id === sel.invoice) : undefined;

  return (
    <div className="flex h-screen gap-3 overflow-hidden">
      <Sidebar nav={nav} counts={counts} user={user} asOf={asOf} team={[...TEAM]} />

      <ItemList nav={nav} items={list} />

      <main className="relative flex-1 overflow-y-auto">
        {q.notice && <Notice text={q.notice} tone={q.tone === "bad" ? "bad" : "ok"} />}
        {detail ? (
          <TenantPanel
            detail={detail}
            row={row}
            waiting={!!row && queue.waiting.includes(row)}
            nav={nav}
            user={user}
            asOf={asOf}
          />
        ) : check ? (
          <PaymentPanel check={check} nav={nav} user={user} />
        ) : dup ? (
          <InvoicePanel item={dup} nav={nav} user={user} />
        ) : (
          <div className="grid h-full place-items-center text-sm text-muted-foreground">Nothing here. Nice.</div>
        )}
      </main>
    </div>
  );
}

function chaseItem(r: ChaseRow, user: string | null): ListItem {
  const l = r.ledger;
  return {
    key: `t:${l.tenant.id}`,
    select: { tenant: l.tenant.id },
    title: l.tenant.name,
    amount: kr(l.overdue),
    lines: [
      `${l.daysOverdue} days late · late ${l.history.late} of ${l.history.of}`,
      r.owner ? `Owner: ${r.owner === user ? "you" : r.owner}` : "No owner yet",
    ],
    tone: l.daysOverdue > 30 ? "late" : "warn",
  };
}

function ago(on: string, asOf: string) {
  const d = daysBetween(on, asOf);
  return d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
}

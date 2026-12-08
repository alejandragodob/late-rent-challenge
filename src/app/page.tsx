import { cookies } from "next/headers";
import type { ChaseRow } from "@/domain/queue";
import { DEFAULT_RULES } from "@/domain/queue";
import type { TenantLedger } from "@/domain/ledger";
import { loadQueue, resolveAsOf, TEAM } from "@/server/state";
import { claimTenant, logContact, resolvePayment, reviewInvoice, setUser } from "./actions";

export const dynamic = "force-dynamic";

const kr = (n: number) => `${n.toLocaleString("da-DK")} kr`;
const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const asOf = resolveAsOf(params.asOf);
  const user = (await cookies()).get("user")?.value ?? null;
  const { queue } = await loadQueue(asOf);
  const toChase = queue.firstReminder.length + queue.followUp.length;
  const notice = params.notice;

  return (
    <main>
      <header className="top">
        <div>
          <h1>Rent follow-up</h1>
          <p className="sub">
            Bank data up to <b>{fmtDate(asOf)}</b>. Everything below is recalculated from the bank export on every
            load.
          </p>
        </div>
        <div className="controls">
          <form action={setUser} className="inline">
            <input type="hidden" name="asOf" value={params.asOf ?? ""} />
            <label htmlFor="user">You are</label>
            <select id="user" name="user" defaultValue={user ?? ""}>
              <option value="" disabled>
                pick…
              </option>
              {TEAM.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <button>Save</button>
          </form>
          <form className="inline" method="get">
            <label htmlFor="asOf">As of</label>
            <input id="asOf" type="date" name="asOf" defaultValue={asOf} />
            <button>Go</button>
          </form>
        </div>
      </header>

      {notice && <div className={`notice ${notice.startsWith("Not logged") ? "bad" : ""}`}>{notice}</div>}

      <div className="summary">
        <Stat n={queue.checkPayments.length + queue.checkInvoices.length} label="to check before chasing" />
        <Stat n={toChase} label="to contact today" />
        <Stat n={queue.waiting.length} label="waiting for a reply" />
        <Stat n={queue.onHold.length} label="on hold: might have paid" />
      </div>

      <section className="priority">
        <header>
          <h2>1 · Check these payments first ({queue.checkPayments.length})</h2>
          <p>
            Money arrived without a usable reference. Until someone says whose it is,{" "}
            {queue.onHold.length} tenants are on hold so nobody chases a tenant who paid.
          </p>
        </header>
        {queue.checkPayments.length === 0 && <p className="empty">Nothing to check.</p>}
        {queue.checkPayments.map(({ payment, suggestions }) => (
          <div className="payment" key={payment.id}>
            <div>
              <b>{kr(payment.amount)}</b>
              <div className="small">
                {fmtDate(payment.booked_at)} · {payment.id}
              </div>
              <div className="small">
                Reference: <code>{payment.reference || "(empty)"}</code>
              </div>
            </div>
            <div className="suggestions">
              {suggestions.slice(0, 4).map((s) => (
                <div className="suggestion" key={s.tenant.id}>
                  <span>
                    {s.tenant.name} <span className="small">owes {kr(s.overdue)}</span>
                    {s.why.length > 0 && <span className="small"> · {s.why.join(", ")}</span>}
                  </span>
                  <form action={resolvePayment} className="inline">
                    <input type="hidden" name="asOf" value={asOf} />
                    <input type="hidden" name="paymentId" value={payment.id} />
                    <input type="hidden" name="tenantId" value={s.tenant.id} />
                    <button>It&apos;s theirs</button>
                  </form>
                </div>
              ))}
              {suggestions.length > 4 && <span className="small">+ {suggestions.length - 4} less likely</span>}
              <form action={resolvePayment} className="inline">
                <input type="hidden" name="asOf" value={asOf} />
                <input type="hidden" name="paymentId" value={payment.id} />
                <input type="hidden" name="tenantId" value="" />
                <button>Not rent</button>
              </form>
            </div>
          </div>
        ))}
      </section>

      {queue.checkInvoices.length > 0 && (
        <section className="priority">
          <header>
            <h2>2 · Possible billing errors ({queue.checkInvoices.length})</h2>
            <p>Two invoices for the same tenant and month. Not counted as debt until someone confirms.</p>
          </header>
          <table>
            <tbody>
              {queue.checkInvoices.map(({ invoice, duplicateOf }) => (
                <tr key={invoice.id}>
                  <td>
                    <b>{invoice.tenant}</b>
                    <div className="small">{invoice.address}</div>
                  </td>
                  <td>
                    {invoice.id} duplicates {duplicateOf.id} ({invoice.period}, {kr(invoice.amount)})
                  </td>
                  <td className="num">
                    <form action={reviewInvoice} className="inline">
                      <input type="hidden" name="asOf" value={asOf} />
                      <input type="hidden" name="invoiceId" value={invoice.id} />
                      <button name="verdict" value="duplicate">
                        It&apos;s a duplicate
                      </button>
                      <button name="verdict" value="valid">
                        It&apos;s real
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <ChaseSection
        title={`3 · Send a first reminder (${queue.firstReminder.length})`}
        hint={`Late more than ${DEFAULT_RULES.graceDays} days, nobody has contacted them yet.`}
        rows={queue.firstReminder}
        asOf={asOf}
        user={user}
        action="Mark emailed"
      />
      <ChaseSection
        title={`4 · Follow up (${queue.followUp.length})`}
        hint={`Contacted ${DEFAULT_RULES.followUpAfterDays}+ days ago and still not paid.`}
        rows={queue.followUp}
        asOf={asOf}
        user={user}
        action="Mark followed up"
      />
      <ChaseSection
        title={`Waiting for a reply (${queue.waiting.length})`}
        hint="Contacted recently. They come back here automatically when it's time, or drop off when they pay."
        rows={queue.waiting}
        asOf={asOf}
        user={user}
      />

      <details>
        <summary>On hold: might have paid ({queue.onHold.length})</summary>
        <HoldTable rows={queue.onHold} />
      </details>
      <details>
        <summary>
          In the grace period ({queue.withinGrace.length}) — under {DEFAULT_RULES.graceDays} days late
        </summary>
        <HoldTable rows={queue.withinGrace} />
      </details>
    </main>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div className="stat">
      <b>{n}</b>
      <span>{label}</span>
    </div>
  );
}

function ChaseSection(props: {
  title: string;
  hint: string;
  rows: ChaseRow[];
  asOf: string;
  user: string | null;
  action?: string;
}) {
  const { title, hint, rows, asOf, user, action } = props;
  return (
    <section>
      <header>
        <h2>{title}</h2>
        <p>{hint}</p>
      </header>
      {rows.length === 0 ? (
        <p className="empty">Nobody here.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Tenant</th>
              <th className="num">Owes</th>
              <th>Late</th>
              <th>History</th>
              <th>Owner</th>
              <th>{action ? "" : "Last contact"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <ChaseRowView key={row.ledger.tenant.id} row={row} asOf={asOf} user={user} action={action} />
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function ChaseRowView({ row, asOf, user, action }: { row: ChaseRow; asOf: string; user: string | null; action?: string }) {
  const { ledger: l, owner, contacts, nextOn } = row;
  const chronic = l.history.of >= 3 && l.history.late / l.history.of >= 0.5;
  return (
    <tr>
      <td>
        <b>{l.tenant.name}</b>
        <div className="small">{l.tenant.address}</div>
      </td>
      <td className="num">
        {kr(l.overdue)}
        <div className="small">
          {l.open.length} {l.open.length === 1 ? "month" : "months"}
          {l.partlyPaid && " · partly paid"}
        </div>
      </td>
      <td>
        <span className={`pill ${l.daysOverdue > 30 ? "bad" : "warn"}`}>{l.daysOverdue} days</span>
        <div className="small">since {fmtDate(l.oldestDueAt!)}</div>
      </td>
      <td>
        <span className={chronic ? "pill bad" : "small"}>
          late {l.history.late} of {l.history.of}
        </span>
      </td>
      <td>
        {owner ? (
          <span className={`pill ${owner === user ? "mine" : ""}`}>{owner === user ? "You" : owner}</span>
        ) : (
          <form action={claimTenant} className="inline">
            <input type="hidden" name="asOf" value={asOf} />
            <input type="hidden" name="tenantId" value={l.tenant.id} />
            <button disabled={!user}>Take it</button>
          </form>
        )}
      </td>
      <td>
        {contacts[0] && (
          <div className="small">
            {contacts[0].by} · {fmtDate(contacts[0].on)}
            {contacts.length > 1 && ` · ${contacts.length} contacts`}
            {contacts[0].note && <div>“{contacts[0].note}”</div>}
            {!action && nextOn && <div>Back in the queue {fmtDate(nextOn)}</div>}
          </div>
        )}
        {action && (
          <form action={logContact} className="inline">
            <input type="hidden" name="asOf" value={asOf} />
            <input type="hidden" name="tenantId" value={l.tenant.id} />
            <input type="text" name="note" placeholder="Note (optional)" />
            <button className="primary" disabled={!user || (!!owner && owner !== user)} title={owner && owner !== user ? `${owner} owns this tenant` : undefined}>
              {action}
            </button>
          </form>
        )}
      </td>
    </tr>
  );
}

function HoldTable({ rows }: { rows: TenantLedger[] }) {
  if (!rows.length) return <p className="empty">Nobody here.</p>;
  return (
    <table>
      <tbody>
        {rows.map((l) => (
          <tr key={l.tenant.id}>
            <td>
              <b>{l.tenant.name}</b>
              <div className="small">{l.tenant.address}</div>
            </td>
            <td className="num">{kr(l.overdue)}</td>
            <td>{l.daysOverdue} days</td>
            <td className="small">
              {l.possiblePayments.length > 0
                ? `Could match ${l.possiblePayments.length} unplaced payment${l.possiblePayments.length > 1 ? "s" : ""}: ${l.possiblePayments.map((u) => u.payment.id).join(", ")}`
                : "Inside grace period"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

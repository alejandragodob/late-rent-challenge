# Late rent: rent follow-up queue

Rumli's late-rent screens for Sarah and Jonas: which payments to check first, who to chase, a drafted reminder for each, and a live lock so two people never email the same tenant. Read **[DECISIONS.md](DECISIONS.md)** first. It explains why this isn't the tick-box list that was asked for. The version built within the 2-hour timebox is tagged [`timebox-2h`](../../tree/timebox-2h); `main` is the redesign that followed (DECISIONS.md, section 9).

## Run it

```bash
npm install
npm run dev                    # http://localhost:3000 (or: npm run dev -- -p 3001)
npm test                       # matcher, ledger, late list, drafts + checks on the real data
```

Requires Node 20+. State is stored in `late-rent.db` (SQLite, created on first start; set `DB_PATH` to move it).

## Try it

The demo is signed in as Sarah (no login step). Add `?as=Jonas` to the URL in a second tab to be Jonas at the same time. "Today" is the last bank booking, 13 Oct 2026.

**Overview** (`/`): October's collection, late tenants, payments to check, the share paid within 7 days, *Needs your attention* (ranked by what's likely to cost money), *Team activity* (live first) and the 12-month chart.

**Rent** (`/rent`): this month's collection (click a part of the bar to see who), the last 12 months (paid on time / late / not yet), who owes most, and the bank's last 7 days.

**Late rent** (`/rent/late`):

1. *Check before emailing*: one line per payment Rumli couldn't place. Louise Hansen's says the 7.900 DKK "husleje hansen" transfer looks like hers; open it and *Yes, it's Louise's* places it, and she leaves the late list. "Could be Noah or Alma": Rumli won't pick, so you choose one and *Place payment*, or leave it and neither gets a reminder.
2. *Draft reminder* on Karen Nowak: the panel drafts a final notice (42 days late) with a payment plan, and says why. Switch the tone to *Friendly*: the text is redrafted. *Send and log*: the toast says it's logged, with *Undo*.
3. The lock: with Sarah's draft for Karen open, open `/rent/late?as=Jonas` in a second tab. Karen's row says "Sarah is writing to Karen now", her button is disabled, and she's not in Jonas's batch.
4. The last check: open Piotr Sørensen's draft (Sarah emailed him on 13 Oct) and press *Send and log*. Rumli asks before sending a second email this soon, and offers "Remind us on 20 Oct instead".
5. *Draft reminders for 31 tenants*: *Send and next* / *Skip* through everyone who's safe to email. The note under the button says who's left out and why.
6. Open Noah Nowak's draft: the panel says he may already have paid (an unplaced 8.500 DKK transfer), and *Send* asks again.
7. Click a name for the tenant page: ledger with the raw bank references, chasing log with the exact messages. Hover any invoice, payment or email and click the comment pin to ask Jonas about *that* line; in Jonas's tab it shows on the row, on the late list ("1 open comment") and at the top of his Overview. Reply, then *Resolve*.
8. On the tenant page, "promised to pay? Pause chasing until …" takes them off the list until that date.

Add `&asOf=2026-10-21` to jump a week ahead: emails from 13 Oct are due a follow-up. Nothing is emailed for real; *Send and log* records it in Rumli.

## Layout

```
data/                  invoices.json, payments.json (as received)
src/domain/            all the logic, plain TypeScript, no framework
  matching.ts          tie payments to tenants (tiers), find duplicate invoices
  reconcile.ts         orchestrates matching + elimination by balance + "not theirs" decisions
  ledger.ts            per-tenant balance, oldest-first allocation
  duplicates.ts        decides if a second invoice is a duplicate, a real charge, or unclear
  queue.ts             payments/invoices to check; contact rules
  chase.ts             the late list: state per tenant, order, batch, "emailed recently"
  draft.ts             the reminder email, tone suggestion, "why this draft"
  attention.ts         Needs your attention, ranked
  activity.ts          the team feed
  overview.ts          the dashboard numbers and the 12 months
  tenant.ts            a tenant's statement with the running balance
  comments.ts          pinned comment threads: who, what it's on, replies, resolved
  *.test.ts            unit tests + tests on the real data
src/db/                Drizzle schema: emails sent, payment decisions, invoice reviews, snoozes, comments
src/server/state.ts    loads data + decisions, builds the list
src/server/presence.ts who's online, on which page, and who holds which draft (in memory)
src/app/               Overview (page.tsx), rent (overview), rent/late, rent/late/[tenantId], server actions
src/app/_ui/           shell, drafting panel, check panel, comments, toast, presence
src/app/api/presence   the presence heartbeat
```

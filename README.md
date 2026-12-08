# Late rent: rent follow-up queue

A shared to-do for Sarah and Jonas: which payments to check, who to remind, who to follow up, and who to leave alone. Read **[DECISIONS.md](DECISIONS.md)** first. It explains why this isn't the tick-box list that was asked for.

## Run it

```bash
npm install
npm run dev                    # http://localhost:3000 (or: npm run dev -- -p 3001)
npm test                       # matcher, ledger, queue + checks on the real data
```

Requires Node 20+. State is stored in `late-rent.db` (SQLite, created on first start; set `DB_PATH` to move it).

## Try it

The demo is signed in as Sarah (no login step). Tenants are split between Sarah and Jonas; *Needs attention* is Sarah's own and opens straight on the first one to deal with. *Activity* shows who did what. Add `&as=Jonas` to the URL in a second tab to be Jonas at the same time.

Rent opens on the **Overview**: this month's collection, what's owed, your day, who owes most, the last 12 months and this week's payments. Click any number to get to the tenants behind it.

1. *Needs attention → Check*: open Ida Johansen. Rumli says one 8.900 DKK payment is most likely hers; *It's Ida's* confirms it. Open Lars Schmidt: Rumli can't tell his payments from another tenant's, so it offers a ready-written question to ask him. Open Clara Nielsen: the payment probably isn't hers, and Rumli says whose it fits better.
2. *Needs attention → Remind*: open Karen Nowak. In a second tab open `/?view=activity&t=T012&as=Jonas` and start typing in the message: Sarah's tab shows "Jonas is writing to Karen now". As Jonas, click *Send message* (a Gmail draft opens), then *Yes, it's sent*. Sarah's tab updates by itself: Karen is *Waiting*, and *Activity* shows "Jonas wrote to Karen" with the message.
3. Two tabs both as Sarah, same tenant: confirm in one, then in the other. The second is refused, "you already wrote to … on …". That's the double email from Sarah's message, stopped on the server.
4. Add `&asOf=2026-10-21` to the URL to jump a week ahead: that tenant is back under *Follow up*. (There's no date picker on screen; the page always shows "today" as the last bank booking, 13 Oct 2026.)

## Layout

```
data/                 invoices.json, payments.json (as received)
src/domain/           all the logic, plain TypeScript, no framework
  matching.ts         tie payments to tenants (tiers), find duplicate invoices
  reconcile.ts        orchestrates matching + elimination by balance
  ledger.ts           per-tenant balance, oldest-first allocation, history
  queue.ts            turns balances + contacts into today's actions; double-contact guard
  duplicates.ts       decides if a second invoice is a duplicate, a real charge, or unclear
  overview.ts         the dashboard numbers: this month, arrears, 12 months, this week
  advice.ts           Rumli's read: whose payment it likely is, when to escalate, who looks after whom
  activity.ts         who did what: the team's actions and Rumli's own, by day
  *.test.ts           unit tests + tests on the real data
src/db/               Drizzle schema: contacts, owners, payment decisions, invoice reviews
src/server/state.ts   loads data + decisions, builds the queue
src/server/presence.ts who has which tenant open right now (in memory, not the DB)
src/app/              the Rent page (Overview, Activity, Needs attention) + server actions
src/app/api/presence  the presence heartbeat
```

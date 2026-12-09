# Late rent

Rumli's late-rent screens for Sarah and Jonas: which payments to check first, who to chase, a drafted reminder for each, and a live lock so two people never email the same tenant.

**Start with [DECISIONS.md](DECISIONS.md)**: why this isn't the tick-box list that was asked for. The 2-hour version is tagged [`timebox-2h`](../../tree/timebox-2h); `main` is where I took it afterwards.

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # matching, ledger, lists, drafts, plus checks on the real data
```

Node 20+. Decisions are stored in `late-rent.db` (SQLite, created on first start). Delete it to start over.

## Try it (10 minutes)

You're Sarah. Open a second tab with `?as=Jonas` to be Jonas at the same time. "Today" is 13 Oct 2026.

1. **Overview** (`/`): the month at a glance, *Needs your attention*, *Team activity*.
2. **Late rent → Check before emailing.** "Looks like Louise Hansen": *Yes, it's Louise's*, and 7.900 DKK comes off what she owes. "Could be Noah or Alma": Rumli won't pick. Leave it for step 5.
3. **The lock.** Open *Draft reminder* on Karen Nowak. In Jonas's tab, Karen's row says "Sarah is writing to Karen now".
4. **Send.** Back as Sarah: switch the tone, then *Send and log*. The toast offers *Undo*.
5. **The checks on Send.** Open Karen's draft again: Rumli warns she was emailed today. Open Noah Nowak's: he may already have paid.
6. **The batch.** *Draft reminders for …* steps through everyone safe to email, and says who it skips and why.
7. **A tenant page.** Click a name. Hover a ledger row and click the pin to comment; it shows up at the top of Jonas's Overview. Try "Promised to pay? Pause chasing until".
8. **Rent** (`/rent`): click a part of *October so far* to see who's behind it.

Add `?asOf=2026-10-21` to jump a week: today's emails become due a follow-up. Nothing is emailed for real.

## Layout

```
data/              invoices.json, payments.json, as received
src/domain/        all the logic, plain TypeScript, with tests
  matching.ts      payment → tenant, in tiers
  reconcile.ts     runs matching, elimination by balance, people's decisions
  ledger.ts        balances, oldest debt first
  duplicates.ts    is a second invoice a copy?
  queue.ts         payments to check, ranked suggestions
  chase.ts         the late list and its order
  draft.ts         the reminder email and its tone
  attention.ts     Needs your attention
  activity.ts      Team activity
  overview.ts      the month and the last 12 months
  tenant.ts        a tenant's statement, running balance
  comments.ts      pinned comment threads
src/db/            what people decided (Drizzle, SQLite)
src/server/        loads the data, live presence and locks
src/app/           pages, server actions, UI (_ui/)
```

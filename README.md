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

1. Pick **Sarah** in "You are".
2. Section 1: assign a payment with *It's theirs*. Tenants it releases move out of *on hold*.
3. Section 3: *Mark emailed* on a tenant. They move to *Waiting*, and Sarah becomes the owner.
4. Open a second browser as **Jonas** and try the same tenant: refused.
5. Set **As of** to `2026-10-21`: that tenant is back under *Follow up*.

## Layout

```
data/                 invoices.json, payments.json (as received)
src/domain/           all the logic, plain TypeScript, no framework
  matching.ts         tie payments to tenants (tiers), find duplicate invoices
  reconcile.ts        orchestrates matching + elimination by balance
  ledger.ts           per-tenant balance, oldest-first allocation, history
  queue.ts            turns balances + contacts into today's actions; double-contact guard
  *.test.ts           unit tests + tests on the real data
src/db/               Drizzle schema: contacts, owners, payment decisions, invoice reviews
src/server/state.ts   loads data + decisions, builds the queue
src/app/              one page + server actions
```

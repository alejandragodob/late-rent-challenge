# Decisions: Late rent

## TL;DR

Sarah asked for **a list of late tenants with a tick box**, "so Jonas sees it too". I built **a shared chasing queue** instead:

- **The tick box fixes the wrong failure.** The tenant who complained **had already paid**. The list was wrong before anyone split it.
- **A tick has no lifecycle.** Who ticked it, when, and when does it reset? A log of who emailed whom answers that.
- The page answers one question: **what should I do today, and is it safe to do?**

The 2-hour version is tagged [`timebox-2h`](../../tree/timebox-2h). `main` is where I took it afterwards (see [After the timebox](#after-the-timebox)).

## The problem

| Failure in Sarah's message | Cause | Fixed by a tick box? | Fixed here by |
|---|---|---|---|
| Two emails to the same tenant, two days apart | No shared record | Partly | Live lock while writing, every send logged, a check on Send (D6) |
| The tenant **had already paid** | Free-text references weren't matched | **No** | Matching (D2), and anyone who might have paid is checked first (D4) |

## What the data says

1,201 invoices, 1,256 payments, 100 tenants, Nov 2025 to Oct 2026. "Today" is the last bank booking, **13 Oct 2026**.

- **89% of payments are easy:** 1,117 have the invoice number in the reference.
- **11% are free text** (`husleje schmidt`, `2026-02 rent`, `rent`, empty). 79 can be placed by name, **60 can't** without guessing.
- **17 of those 60 matter today:** they could be the money of **25 late tenants**, who aren't chased until someone checks.
- **Lateness is concentrated:** 22 tenants account for every late payment. 78 were never late.
- **Paid within 7 days of the due date** fell from **82% to 43%** in a year.
- **Edge cases:** 7 tenants pay in two halves; Lars Kowalski was invoiced twice for March; Piotr Sørensen is 4 months behind (44.000 DKK).

## Hypotheses behind the ask

| Hypothesis | What I found | Verdict |
|---|---|---|
| The problem is coordination | The tenant had paid: accuracy failed first | Partly false |
| "Late" = no payment found | 11% of references are free text | False: needs matching |
| Software can always tell who paid | 60 payments can't be placed safely | False: a person confirms |
| A tick per tenant is enough | No who, no when, no reset | Replaced by a log |
| A list rebuilt each Monday is fine | Late money arrives daily | Recomputed on every page load |
| Split the list between Sarah and Jonas | Same ~22 tenants every month; a split goes stale | One shared list with a lock |
| The real fix is this page | The root cause is free-text references | True for now; long term, FI-kort / Betalingsservice |

## Decisions

**D1. Recompute everything, store only what people decided.** Balances and lists are derived from invoices and payments on every request. The database holds emails sent, payment and invoice decisions, pauses and comments. Nothing goes stale.

**D2. Match in tiers, never on the amount alone.** In order: a person's decision; invoice number in the reference; a name that fits one tenant; a name that fits several, but only one was missing money. Everything else stays unplaced, with ranked suggestions. 13 tenants pay exactly 10.200 DKK; guessing by amount is how you chase someone who paid.

**D3. Money pays the oldest debt first.** Whatever month the reference names. Split, catch-up and early payments need no special cases.

**D4. "Might have paid" beats "late".** Payments Rumli can't place come first, in *Check before emailing*: one line each ("7.200 DKK · 10 Sept · "husleje" · Could be Lars or Victor"). Open one to decide:
- **A clear match:** "Looks like Louise Hansen", one *Yes, it's Louise's*.
- **A tie:** the evidence is said once ("2 late tenants owe exactly this amount"), then you pick one tenant and *Place payment*.
- **Not sure:** leave it. Nobody it might belong to gets a reminder until it's placed. *None of these* is remembered, so that payment stops flagging them.

**D5. One shared list, in the order you'd act.** *Who to chase* lists each late tenant once: not contacted, then *possible payment*, then contacted ("Jonas · 11 Oct", follow-up after 7 days), then paused. Then longest late, most owed. Filters: *All late*, *Not contacted*, *Emailed* (then *Anyone / Me / Jonas*). No owners per tenant: the lock (D6) prevents clashes at the moment they'd happen; fixed owners would belong to buildings, in Rumli itself.

**D6. Three guards against a double email.**
1. **A lock while someone writes.** Jonas sees "Sarah is writing to Karen now"; his button reads "Sarah is on it", and the server refuses his send.
2. **Every send is logged by itself.** *Send and log* stores who, when, tone and the exact text. Emailed from Gmail or called? "Log it" on every row.
3. **One last check on Send.** The server rereads the log *and the bank*, and asks before a second email within 5 days, or before emailing someone who may have paid ("Noah may already have paid. A 8.500 DKK transfer on 1 August could be theirs"). The draft panel warns up front too.

It asks rather than refuses: a second email can be right (the tenant asked for the invoice). The lock already stops two people at once.

**D7. Rumli drafts, a person sends.** The draft uses only the data: amount, each open invoice, how to pay, "Already paid? Reply with the date". *Why this draft* explains it ("42 days late, no reminder yet, paid late 8 of 12 months"). Tone: **final notice** after 2 reminders or 30 days late, **firm** after one reminder or for chronic late payers, else **friendly**. Payment plan offered past 30 days. No fees, no legal threats. *Draft reminders for 31 tenants* steps through everyone safe to email, and says who it skips and why.

**D8. Duplicate invoices: Rumli decides, a person only when it's unclear.** Different amount, or paid by its own number: **real**. Same amount, same day, usual rent: **a copy**, never debt. Anything else waits for a person and isn't counted. Lars's INV-0618 is a copy of INV-0617, so it's cancelled automatically.

**D9. Comments pinned to what they're about, like Figma.** Every invoice, payment and email row has a pin. A thread opens under the row ("On Rent July · INV-0862"), with replies and *Resolve*. Threads waiting on you top the Overview; the late list shows "1 open comment"; a thread is a link (`?c=invoice:INV-0862`). Replaced a free "note for Jonas" box that said neither what it was about nor whether it was answered.

**D10. "Promised to pay" pauses chasing.** On the tenant page: "Piotr promised to pay? Pause chasing until [date]". He leaves the list and the batch, and comes back that day.

**D11. Every action has a name.** Emails, placed payments and invoice decisions all record who and when, because the name tells a colleague who to ask. The demo is Sarah; `?as=Jonas` makes a second tab Jonas. Real accounts would only change who's signed in.

**D12. Presence and the lock live in memory.** Each tab sends a heartbeat every 3 s: who, which page, which draft. The lock goes when the draft is sent or closed, after 12 s without a heartbeat, or after 10 min idle. Open screens refresh when anyone records something. Not stored: they're stale in seconds. Trade-off: one server process; with more, Redis or websockets. The send check (D6.3) reads the database, so it holds even if a lock is lost.

**D13. Rumli's look, accessible charts.** Colours, type and shapes from rumli.com's tokens: cream, deep teal, near-black pill buttons, Plus Jakarta Sans, a serif accent (Newsreader standing in for Rumli's commercial Nantes). Charts:
- **Blue / amber / brick** for paid on time / late / not yet. Blue against orange stays apart for every kind of colour blindness (checked: ΔE 18). The first teal / gold / rust set passed only just, and the teal blurred into the accent.
- **Never colour alone:** every chart has numbers, a legend and a table; every status chip has words.
- **Axes start at 0.** The brief suggested 80%, but the real values fall to 43%, and a cut axis exaggerates.
- **Clickable:** each part of *October so far* lists the tenants behind it.

**D14. Small rules are constants; a boring stack.** Grace 5 days, follow-up 7, "emailed recently" 5, final notice 30, pay by 7: guesses to confirm with Sarah. Next.js 15, TypeScript, SQLite via Drizzle/libsql (no compiler needed), Vitest. All logic is plain functions in `src/domain/`, tested; Postgres is a driver change.

## Trade-offs

- **Cautious by design.** An empty-reference 10.200 DKK payment holds back every late tenant at 10.200. A false "wait" beats a false "you owe us".
- **Matching by elimination is an inference.** Only used once a name narrows it down, and labelled so it can be audited.
- **"Today" is fixed at 13 Oct**, the last bank booking. Add `?asOf=2026-10-21` to jump a week.
- **Undo is short:** 10 minutes for your own email. Payment decisions can be overwritten, but there's no history view.

## Questions I'd ask Sarah

1. When do you start chasing: day one, or after a grace period?
2. Are the half-payments an agreement? Does the first half count as on track?
3. When you can't tell who paid, what do you do today?
4. After the first email: a second, a formal letter, a call? After how long?
5. Fixed owners per building, or one shared list?
6. Where do you send email from? Should Rumli send it?
7. Which bank and export? Could we connect directly?
8. Do you offer FI-kort or Betalingsservice?
9. What would make next Monday a success?

## Benchmark

| Product | What I took from it |
|---|---|
| AppFolio Bank Feed | Auto-match the sure cases, rank suggestions for the rest |
| Street (UK) | The list and the action live together; every chase is logged |
| Arthur Online (UK) | Escalation is a schedule, not a weekly manual pass |
| Chaser (Xero) | Stale payment data causes false reminders |
| Dinero, Boligflow (DK) | Fix matching at the source: FI-kort, Betalingsservice |

## After the timebox

The 2-hour version answered the question with one long page of tables. Afterwards I followed a design brief for Rumli's *Late rent* screens:
- **Overview** (`/`): the month's numbers, *Needs your attention* (ranked by money at risk), *Team activity*, the on-time trend.
- **Rent** (`/rent`): this month and 12 months, clickable; who owes most; the bank's last 7 days.
- **Late rent** (`/rent/late`): the checks, then *Who to chase*.
- **Tenant page**: ledger with raw bank references, chasing log, comments.
- **Drafting panel**: opens on any page, as a URL that survives a reload.

The matching and ledger logic didn't change. New logic is in `src/domain/` with tests.

**Tried and dropped:** owners by street with *My tenants* (D5); a free notes box (D9); a refusal instead of a question on Send (D6); a two-column grid of payment cards, then a button per tenant (D4); an on-page explainer of how double emails are stopped (the product shows it when it matters).

**Left out, for lack of data:** tenant replies, maintenance and lease renewals. Their menu items are shown disabled. Faces are Unsplash stand-ins (`public/photos/CREDITS.txt`); emails are `@example.com`.

### Review against the brief

Every path to an email, checked against both failures:

| Moment | Stops "two emails" | Stops "already paid" |
|---|---|---|
| Overview | Activity shows who emailed whom | Checks rank above reminders |
| Late rent | "You · 13 Oct", "Jonas is writing to Karen now" | *Check before emailing* first; row flagged, left out of the batch |
| Opening a draft, anywhere | The lock | "May already have paid" warning |
| Pressing Send | Asks if emailed in the last 5 days | Asks if a payment might be theirs |
| Gmail or a phone call | "Log it" on every row | "Promised to pay? Pause" |
| A question for Jonas | A comment pinned to the row | Asked where the payment is |
| The tenant pays | Gone on the next bank sync | Balances are recomputed |

This review found and fixed four gaps: drafts opened outside the late list didn't warn about possible payments; outside emails couldn't be logged after the first; a promise to pay had nowhere to go; notes didn't say what they were about.

**Still open:** tenant replies aren't read; a call is logged as "emailed outside Rumli"; comments notify only inside Rumli.

## Next

1. **Talk to Sarah**, then tune the rules.
2. **Send for real and read replies** (Gmail API), in Danish too; "pays Friday" pauses chasing.
3. **Fix references at the source:** FI-kort on every invoice, starting with the ~15 tenants who type names.
4. **An escalation step** after a final notice: a call, a written plan, a formal demand.
5. **A daily bank feed**, Postgres, real accounts and a decision history.

## How I used AI

I worked with Claude throughout: exploring the data, challenging the ask, writing code and tests. The product decisions are mine. Every number here comes from running code on the data.

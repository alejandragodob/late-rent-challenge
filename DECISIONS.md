# DECISIONS.md — Late rent

## TL;DR

Sarah asked for **a list of late tenants with a tick box**. I built **a shared action queue** instead, for two reasons:

1. Her story has two failures, and the tick box fixes only one of them. The tenant who complained **had already paid**. The weekly list was wrong before anyone split it. A shared tick on a wrong list just lets two people send the wrong email faster.
2. A tick box has no lifecycle. When does it reset? Who ticked it, and when? A queue answers that: each tenant is in exactly one place (*check first*, *first reminder*, *follow up*, *waiting*, *on hold*), and moves on by itself when time passes or money arrives.

The page answers one question: **what should I do today, and is it safe to do?**

## 1. What Sarah asked vs. what went wrong

| Failure in her message | Cause | Fixed by her ask? | Fixed here by |
|---|---|---|---|
| She and Jonas emailed the same tenant two days apart | No shared record of who contacted whom | Yes | Contact log + owner per tenant + a server-side check that refuses a second contact within 7 days |
| That tenant **had already paid** | Payments with free-text references weren't matched to her | **No** | Matching engine + an *on hold* state for anyone who might have paid |

## 2. What the data says

1,201 invoices and 1,256 payments for 100 tenants, Nov 2025 – Oct 2026. Last bank booking **2026-10-13**, which the app uses as "today".

- **89% of payments are easy:** 1,117 have the invoice ID in the reference.
- **11% are free text** (139): `Kasper`, `husleje schmidt`, `2026-02 rent`, `rent`, or empty.
  - 73 name exactly one tenant → matched.
  - 6 name several tenants, but only one of them was missing money → matched (e.g. `husleje sørensen`: Magnus Sørensen had paid every invoice by ID, so it's Piotr's).
  - 60 can't be placed safely: no name, or a name that fits two tenants who both owe (Louise and Laura Hansen both pay 7,900).
- Of those 60, only **17 matter today**: they could explain the debt of **25 tenants**, who are put on hold until someone checks.
- **Split payments:** 7 tenants pay every month in two halves. Sometimes the second half never comes.
- **Billing error:** Lars Kowalski has two invoices for March 2026 (INV-0617/0618) and paid one.
- **Lateness is concentrated:** 22 tenants account for all late payments, each late 8+ months out of 12. 78 were never late.
- Piotr Sørensen is **4 months behind** (44,000 kr). The weekly list wouldn't show that this is a different kind of problem from "12 days late".

## 3. Hypotheses behind the ask, challenged

| # | Hypothesis implied by the ask | What I found | Verdict |
|---|---|---|---|
| H1 | The problem is coordination | The angry tenant had paid. Accuracy failed first. | Partly false |
| H2 | "Late" = invoice with no payment found | 11% of payments have free-text references, plus splits and duplicates | False, needs a matcher |
| H3 | Software can always tell who paid | 60 payments can't be placed without guessing | False, a human confirms |
| H4 | A tick per tenant is enough | No reset, no who/when | Replaced by a contact log |
| H5 | A list rebuilt each Monday is fine | Late money arrives daily, mostly 5–10 days after the due date | Recomputed on every page load |
| H6 | Split the list between Sarah and Jonas each week | The same ~22 tenants are late every month | One owner per tenant |
| H7 | Late tenants are random | 22 chronic, 78 never late | History shown on every row |
| H8 | The real fix is this page | Root cause is free-text references | True for 2h. Long term: FI-kort / Betalingsservice |

## 4. Decisions

**D1. Recompute everything, store only human decisions.**
Balances, states and the queue are derived from invoices + payments on every request. The database stores only what people decided: contacts, owners, "this payment is X's", "this invoice is a duplicate". Nothing can go stale, and re-importing the bank export just works.

**D2. Match in tiers. Never guess from the amount alone.**
1. A person's decision.
2. Invoice ID in the reference.
3. A name that fits exactly one tenant (amount ≤ their rent).
4. A name that fits several tenants, but only one of them was missing money at the time.

Everything else stays unmatched with ranked suggestions. Each match records *how* it was made. Guessing from the amount alone is how you chase a tenant who paid. There are 13 tenants at 10,200 kr.

**D3. Money pays the oldest debt first.**
Payments go to the tenant's oldest open invoice, whatever month the reference names. This handles split payments, catch-up payments and prepayments without special cases, and it's how most people think about debt.

**D4. "On hold" beats "late" when in doubt.**
If an unplaced payment *could* be a tenant's, they're not in any reminder list until someone resolves it. That's the state that prevents "she'd already paid". The cost: 25 tenants wait behind 17 checks. Each check takes seconds, and one check often releases several tenants.

**D5. A queue, not a list.**
- *Check first*: unplaced payments, suspected duplicate invoices.
- *First reminder*: more than 5 days late, not contacted since the debt started.
- *Follow up*: contacted 7+ days ago, still not paid.
- *Waiting*: contacted recently; comes back by itself.

When money arrives, the tenant disappears from every list.

**D6. Double contact is prevented on the server, not just hidden in the UI.**
Logging a contact is refused if anyone contacted that tenant in the last 7 days, checked at the moment of writing. If Sarah and Jonas both have the page open, the second click fails with "Sarah already contacted X on …". There's a test for exactly the incident in her message.

**D7. One owner per tenant.**
Whoever sends the first reminder owns that tenant (or clicks *Take it*). Only the owner can log contacts. Chronic late payers get one consistent person instead of a weekly coin flip.

**D8. Suspected duplicate invoices aren't debt until confirmed.**
A second invoice for the same tenant and month is shown under *Possible billing errors* and left out of the balance. A billing mistake shouldn't become a reminder.

**D9. Small rules are constants, for now.**
Grace period 5 days, follow-up after 7 days. These are guesses, and they're questions for Sarah (see 6).

**D10. Stack.**
Next.js 15 (server components + server actions), TypeScript, SQLite with Drizzle (through libsql, which installs without a compiler, so `npm install` just works), Vitest. It's close to Rumli's stack, and moving to Postgres is a driver change. All the logic lives in `src/domain/` as plain functions with no framework, so it's easy to test and easy to move.

**Out of scope, on purpose:** real auth (a "you are Sarah/Jonas" picker), sending emails from the app, bank integration, late fees and formal reminder letters, owner reporting, editing rules in the UI.

## 5. Trade-offs I'm aware of

- **On hold can be over-cautious.** An empty-reference 10,200 kr payment puts every tenant at 10,200 who owes money on hold. I chose a false "wait" over a false "you owe us".
- **"Today" is the last bank booking**, not the clock, because the data ends on 2026-10-13. There's a date picker to move through time and see follow-ups come back.
- **Elimination by balance (D2.4) is an inference.** It's only used when a name already narrows it to a few tenants, and the match is labeled so it can be audited.
- **No undo** for decisions yet. They're upserts, so a wrong decision can be overwritten, but there's no history view.

## 6. Questions I'd ask Sarah

**What "late" means**
1. When do you start chasing: the day after the due date, or after a grace period? (I guessed 5 days.)
2. The tenants who pay in halves: is that an agreement? Should the first half count as "on track"?
3. Lars has two March invoices. Is one a mistake, and who fixes billing errors?

**How you work**

4. When you can't tell who a payment is from, what do you do today?
5. What happens after the first email? A second one, a formal reminder, a call? After how long? (I guessed 7 days.)
6. Would a fixed owner per tenant work for you and Jonas?
7. Where do you send emails from? Would you want the app to send them?

**Data and success**

8. Which bank and export format? Could we connect directly?
9. Do you offer FI-kort or Betalingsservice? The ~15 tenants who type names could be moved to it.
10. What would make next Monday a success: no false reminders, no double emails, time saved?

## 7. Benchmark

| Product | What it does | What I took from it |
|---|---|---|
| AppFolio Bank Feed | Auto-matches most bank transactions, suggests matches for the rest | Auto-match the sure cases, rank suggestions for the rest |
| Street (UK) | Arrears dashboard; rent allocated by reference; reminders sent from the table and logged | The list and the action live together, and every chase is recorded |
| Arthur Online (UK) | Automated late-rent emails at 7/14/21 days | Escalation is a schedule, not a weekly manual pass |
| Console Cloud / Reapit (AU) | Arrears workflow, "manage by exception" | Humans only see the outliers |
| Chaser (Xero) | Stops chasing on payment; warns that stale payment data causes false reminders | Freshness of payment data is a correctness issue |
| Dinero, eindom, Boligflow (DK) | FI-kort codes / Betalingsservice for rent | Prevent the matching problem at the source |

## 8. How I used AI

I worked with Claude throughout: exploring the data (finding the free-text references, the duplicate invoice, the chronic late payers), challenging Sarah's ask, scaffolding the code and writing tests. The product decisions above are mine. I used AI to find the evidence for them and to move fast on the code. Every number in this file comes from running code on the data, not from reading it.

## 9. Redesign (branch `redesign`, after the 2-hour challenge)

The first version answered "what should I do today?" with one long page of tables. The redesign keeps all the logic and tests and changes only `src/app/`:

- **Inbox layout:** sections on the left, a list in the middle, one tenant or payment on the right. Sarah works through one item at a time with everything she needs on one screen: what's owed, a 12-month on-time/late strip, the history of invoices, payments (and *how* each was matched) and contacts.
- **My day vs whole team:** "My day" shows my tenants plus unowned ones. Checks and holds are shared work, so everyone sees them.
- **On hold explains itself:** the reason ("8,500 kr on 7 Apr, `husleje`, fits 10 tenants") sits where you'd otherwise write, with a one-click "It's Noah's".
- **Every screen is a URL** (`?view=&section=&t=`), rendered on the server. No client state, back button works, a screen can be shared in Slack.
- Tailwind + shadcn/ui-style components, matching Rumli's frontend stack.

## 10. What I'd do next

1. **Talk to Sarah** with the questions above, then tune the grace and follow-up rules.
2. **Send the reminder from the queue** with a template (Danish/English), logged automatically. Removes the "I forgot to tick it" failure.
3. **Fix references at the source:** an FI-kort (+71) code on every invoice, or Betalingsservice, starting with the ~15 tenants who type names. This removes most of section 1 of the queue.
4. **Escalation path** for tenants 30+ days or 2+ months behind (Piotr): a different action than "another email".
5. **Bank feed** instead of a weekly export, so the queue is right every morning.
6. **Postgres + real auth**, with an audit history of decisions.

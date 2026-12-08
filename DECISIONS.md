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
Logging a contact is refused if anyone contacted that tenant in the last 7 days, checked at the moment of writing. If Sarah and Jonas both have the page open, the second click fails with "Not logged: Sarah already wrote to X on …". There's a test for exactly the incident in her message.

**D7. One owner per tenant.**
Every tenant has an owner from day one: Rumli splits tenants between Sarah and Jonas by street, so one person knows a building and its people, and the load is even. Writing to a tenant doesn't change the owner. Your lists show only your tenants: a colleague's tenants are their work, and showing them would just be noise. Chronic late payers get one consistent person instead of a weekly coin flip. (The split by street is a stand-in: in Rumli, properties already have a manager, and reassigning would live there, not in this screen.)

**D8. The platform decides duplicate vs real invoice; a person only when it's unclear.**
A second invoice for the same tenant and month is judged on the evidence (`src/domain/duplicates.ts`):
- Different amount, or the tenant paid it by its own invoice number → **real**, counted as debt.
- Same amount, issued the same day, and it's the tenant's usual rent → **duplicate**, cancelled, never debt.
- Anything else (e.g. same amount but issued another day, which could be a correction) → **unclear**: left out of the balance and put under *Check* in *Needs attention* until someone decides. A billing mistake shouldn't become a reminder.

Every verdict shows its reasons, and a person can overrule it in one click. Settled ones are listed under *Handled by Rumli* and in the tenant's history. On the real data, Lars Kowalski's INV-0618 is a copy of INV-0617 (same 13,900, same day, he paid INV-0617 by number), so it's cancelled automatically and nobody has to look at it.

**D9. Small rules are constants, for now.**
Grace period 5 days, follow-up after 7 days. These are guesses, and they're questions for Sarah (see 6).

**D10. Stack.**
Next.js 15 (server components + server actions), TypeScript, SQLite with Drizzle (through libsql, which installs without a compiler, so `npm install` just works), Vitest. It's close to Rumli's stack, and moving to Postgres is a driver change. All the logic lives in `src/domain/` as plain functions with no framework, so it's easy to test and easy to move.

**D11. One page for everyone, and every action has a name.**
Sarah asked for a page "so Jonas sees it too". So Sarah and Jonas see the same facts: who wrote to whom, when, and what was said. The demo is signed in as Sarah (her photo top right), with no switch on screen: the page speaks to her (*Your day*, *Send message*, "You wrote on 13 Oct") and names Jonas where it's him. `?as=Jonas` signs a second tab in as Jonas, to show two people at once. **Everything a person does records who did it and when**: messages, but also placing a payment and deciding on an invoice (these were first recorded as "the team"; the Activity feed needs the name). Real accounts would set who's signed in; nothing else changes.

**D12. Activity and live presence, so two people don't work on the same tenant.**
*Activity* replaces *My tenants* in the sidebar: what colleagues sent and decided, newest first, with the message itself, and what Rumli did by itself that day (payments matched from the bank, duplicates set aside) folded into one line. It's built per request from the decisions already in the database (`activity.ts`), nothing new is stored. On top, **live presence**: each open tab sends a small heartbeat every 3 seconds (who, which tenant, typing or not). The top bar shows "Jonas · writing to Karen"; a tenant Jonas has open shows "Jonas has Karen open too", and while Jonas types, "Jonas is writing to Karen now. Wait before you send". When anyone records something, open screens refresh by themselves (not while you're typing), so Sarah sees Karen move to *Waiting* the moment Jonas confirms. Presence lives in the server's memory, not the database: it's not a decision, and it's stale after seconds. Trade-off: one server process only; with several, it would move to Redis or a websocket service. The 7-day guard on the server (D6) stays the real protection; presence just makes the clash visible before it happens.

**Out of scope, on purpose:** real accounts and auth (see D11), sending emails directly (the app opens a Gmail draft; the person confirms it went out), bank integration, late fees and formal reminder letters, owner reporting, editing rules in the UI.

## 5. Trade-offs I'm aware of

- **On hold can be over-cautious.** An empty-reference 10,200 kr payment puts every tenant at 10,200 who owes money on hold. I chose a false "wait" over a false "you owe us".
- **"Today" is the last bank booking**, not the clock, because the data ends on 2026-10-13. The page presents that day as today, like a live tool ("Today, Tuesday 13 October", "Bank synced"), with no date picker on screen. To see follow-ups come back, add `?asOf=2026-10-21` to the URL.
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

The first version answered "what should I do today?" with one long page of tables. The redesign keeps the queue logic and its tests; new logic (duplicate verdicts, the overview numbers) went into `src/domain/` with tests.

- **Overview first, then the work.** Rent opens on an **Overview**: how much of this month's rent is in (collected vs. billed, and the 100 units split into paid on time / paid late / not paid), what's owed right now and by how many tenants, *Your day* (how many of your tenants to check, remind, follow up, or wait for), who owes the most, the last 12 months, and this week's payments from the bank with how each was matched. Every number links to the tenants behind it. **Needs attention** is the work, organised **by tenant**: one row per tenant, grouped by what they need (*Check before writing*, *Send a first reminder*, *Follow up*, *Waiting for them*), with chips to narrow it to one kind of work. Payments we couldn't place sit under *Check*, because one decision there can release several tenants. A tenant opens on the right with everything needed to act.
- **Why not sections first:** the first redesign put the queue's five sections in the sidebar. That's the system's model, not Sarah's. She thinks "how is rent going?" and then "who do I need to deal with?", so the sidebar now holds those questions (*Overview*, *Activity*, *Needs attention*), and the queue states became groups inside the tenant list.
- **What the team did, and what needs you:** the sidebar has *Activity* (who did what, and who's working right now, see D12) and right below it *Needs attention*, your own tenants, which opens straight on the first one to deal with. A separate *My tenants* list came and went: everything in it was either in *Needs attention* or needed nothing. The Overview's *Your day* counts only your own work; its totals (collected, owed, who owes most) stay portfolio-wide. Unplaced payments are shared work, so they're in everyone's list.
- **Rumli says what it thinks first** (`advice.ts`). On hold, it reads the unplaced payments against everyone they could be from. If one points at this tenant alone (Louise: "husleje hansen", the exact amount, and she's paid like this before), it says "most likely Louise's", preselects it, and one click confirms. If the bank data can't tell (Noah's five 8,500 DKK "husleje" payments fit Alma just as well), it says so in one sentence, names who else it could be, and the main action becomes **asking Noah**, with the question already written. If the payment fits someone else better, it says "probably not Clara's" and sends you to place the payment. Picking a payment yourself is still there, folded away. Reasons that every payment shares aren't repeated on each row.
- **Escalation hint:** from 3 unpaid months the reminder card says another friendly reminder may not be enough, and suggests a call or a formal demand (Piotr, 4 months).
- **Where it lives in Rumli:** Rumli runs the management itself ("vi opkræver huslejen, afstemmer indbetalingerne og følger op på restancer", rumli.com), so this is a tool for Rumli's own property managers. It sits in the platform under **Rent** (*Overview*, *Activity*, *Needs attention*), next to *Invoices* and *Bank reconciliation*, shown with a left rail of Rumli's areas (Overview, Properties, Tenants, Rent, Maintenance, Documents, Messages). Only these Rent screens are built. Each tenant also shows **what the owner sees** in their Rumli overview ("Following up · We're following up on the remaining payment"), so the team can see how their work reaches the owner.
- **Send message, through Gmail:** the message comes prefilled with the tenant's real numbers ("your rent for July, August, September and October, 44.000 DKK"), different for a first reminder, a follow-up, or asking about a payment. *Send message* opens it as a Gmail draft (to, subject, the text as edited); the card then asks **"Did it go out?"** and only *Yes, it's sent* records it. Logging on the first click would count drafts that were closed unsent; a tick box would be the thing Sarah asked for and we argued against. One explicit confirm is the honest version until the Gmail API sends it (then the confirm disappears). *Sent it another way?* covers a phone call. The challenge data has no e-mail addresses, so the demo uses `firstname.lastname@example.com` (a reserved domain: nothing reaches a real person). Each tenant has a *Messages* thread with the sender's photo, name, date and the exact message.
- **Real faces:** every tenant, and Sarah and Jonas, has a photo, so rows are recognisable at a glance. They're stand-in portraits from Unsplash (free licence, listed in `public/photos/CREDITS.txt`), not part of the challenge data. An unplaced transfer shows a "?" because we don't know who sent it.
- **Less copy:** explanations that repeat what the screen already shows were cut. Each card says one thing and offers one main action.
- **Rumli's look:** dark surfaces, soft status pills and large DKK figures, following Rumli's own product screens. Chart colours are deeper steps of the same mint / sand / coral, checked for colour-blind separation on the dark background, always with a legend.
- **Every screen is a URL** (`?view=review&f=remind&t=T014`), rendered on the server. No client state, back button works, a screen can be shared in Slack.
- Tailwind + shadcn/ui-style components, matching Rumli's frontend stack.

## 10. What I'd do next

1. **Talk to Sarah** with the questions above, then tune the grace and follow-up rules.
2. **Send through the Gmail API.** Today *Send message* opens a Gmail draft and the person confirms it went out. With Rumli's Google Workspace connected (OAuth), it would send directly, in Danish or English, and tenant replies could land in the same thread.
3. **Fix references at the source:** an FI-kort (+71) code on every invoice, or Betalingsservice, starting with the ~15 tenants who type names. This removes most of section 1 of the queue.
4. **Escalation path** for tenants 30+ days or 2+ months behind (Piotr): a different action than "another email".
5. **Bank feed** instead of a weekly export, so the queue is right every morning.
6. **Postgres + real auth**, with an audit history of decisions.

# DECISIONS.md — Late rent

## TL;DR

Sarah asked for **a list of late tenants with a tick box**. I built **a shared action queue** instead, for two reasons:

1. Her story has two failures, and the tick box fixes only one of them. The tenant who complained **had already paid**. The weekly list was wrong before anyone split it. A shared tick on a wrong list just lets two people send the wrong email faster.
2. A tick box has no lifecycle. When does it reset? Who ticked it, and when? A log answers that: each late tenant is in exactly one state (*not contacted*, *a payment to check first*, *contacted by whom and when*, *snoozed*), and moves on by itself when time passes or money arrives.

The page answers one question: **what should I do today, and is it safe to do?**

## 1. What Sarah asked vs. what went wrong

| Failure in her message | Cause | Fixed by her ask? | Fixed here by |
|---|---|---|---|
| She and Jonas emailed the same tenant two days apart | No shared record of who contacted whom | Yes | Every send logged automatically + a live lock while someone writes + a last check at the moment of sending |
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
| H6 | Split the list between Sarah and Jonas each week | The same ~22 tenants are late every month, and a split goes stale | One shared list; a tenant locks while someone writes |
| H7 | Late tenants are random | 22 chronic, 78 never late | History shown on every row |
| H8 | The real fix is this page | Root cause is free-text references | True for 2h. Long term: FI-kort / Betalingsservice |

## 4. Decisions

**D1. Recompute everything, store only human decisions.**
Balances, states and the queue are derived from invoices + payments on every request. The database stores only what people decided: emails sent, "this payment is X's", "this payment isn't X's", "this invoice is a duplicate", snoozes and notes. Nothing can go stale, and re-importing the bank export just works.

**D2. Match in tiers. Never guess from the amount alone.**
1. A person's decision.
2. Invoice ID in the reference.
3. A name that fits exactly one tenant (amount ≤ their rent).
4. A name that fits several tenants, but only one of them was missing money at the time.

Everything else stays unmatched with ranked suggestions. Each match records *how* it was made. Guessing from the amount alone is how you chase a tenant who paid. There are 13 tenants at 10,200 kr.

**D3. Money pays the oldest debt first.**
Payments go to the tenant's oldest open invoice, whatever month the reference names. This handles split payments, catch-up payments and prepayments without special cases, and it's how most people think about debt.

**D4. "Might have paid" beats "late" when in doubt.**
If an unplaced payment *could* be a tenant's, the payment is shown first, in an amber *Check before emailing* panel, and the tenant's row says "Possible payment found. Check above first." They're left out of the batch draft and out of *Needs your attention*, and their *Draft reminder* button is secondary. That's what prevents "she'd already paid". The cost: 25 tenants wait behind 17 checks. Each check takes one click ("Yes, it's Louise's" or "Not theirs"), and one check often releases several tenants. "Not theirs" is stored too, so a payment ruled out for a tenant stops flagging them.

**D5. One list, sorted by what to do next.**
*Who to chase* lists every late tenant once, in this order (`src/domain/chase.ts`):
1. Not contacted, nothing to check: draft a reminder.
2. Not contacted, but a payment might be theirs: check first.
3. Contacted: the chip says by whom and when; *Draft follow-up* once 7 days have passed.
4. Snoozed ("Remind us on 20 Oct"): back on its own on that date.

Then most days late, then most owed. Filters (*All late*, *Not contacted*, *Emailed*) cut the same list; under *Emailed*, "Last emailed by: Anyone · Me · Jonas" narrows it to one person. Who sent the last email is also on every row ("You · 13 Oct", "Jonas · 11 Oct"), so the who-filter is a shortcut, not the only way to see it. When money arrives, the tenant leaves the list.

**D6. Three guards against a double email, in order.**
1. **A lock while someone writes.** Opening a draft locks the tenant for everyone else (D12). Jonas sees "Sarah is writing to Karen now", his button reads "Sarah is on it", and Karen is left out of his batch. If he opens the draft anyway, Send is disabled and the server refuses it.
2. **Every send is logged by itself.** *Send and log* writes who, when, tone, subject and the exact text. There's no tick box to forget. An email sent elsewhere is one click: "Emailed outside Rumli? Log it".
3. **A last check on Send.** The server reads the log *and the bank* again at the moment of sending, and asks one question that covers both: "Jonas emailed Karen on 11 October. That was 2 days ago. A second email this soon can feel like pressure." and/or "Noah may already have paid. A 8.500 DKK transfer on 1 August could be theirs, and Rumli hasn't been able to place it." Then "Send this one anyway?" The drafting panel says both up front too, with "Remind us on {date} instead" and "Check the payment first".

The payment half was added after an end-to-end review (section 9b): the late list flagged "possible payment", but a draft opened from the Overview or the tenant page never saw that row, so the exact email from Sarah's message could still go out. The check used to refuse outright (7 days). It now asks, because there are good reasons for a second email that soon (the tenant replied and asked for the invoice). The refusal was there to catch two people clicking at once; the lock does that job now, before anyone has written a word. The tests cover the incident in her message.

**D7. One shared list, not a split.**
An earlier version gave every tenant an owner (split by street) and showed each person only their tenants. The design brief asked for one shared *Late rent* page, and with the lock (D6) the split isn't needed to stop clashes: the clash is prevented at the moment it would happen, not by a weekly assignment that goes stale. Each person still sees their part through *Emailed*, then *Me* or *Jonas*. If Rumli wants fixed owners, they belong to the property (a manager per building) in Rumli itself; the list would then default to *My buildings*. That's a question for Sarah (6.6).

**D8. The platform decides duplicate vs real invoice; a person only when it's unclear.**
A second invoice for the same tenant and month is judged on the evidence (`src/domain/duplicates.ts`):
- Different amount, or the tenant paid it by its own invoice number → **real**, counted as debt.
- Same amount, issued the same day, and it's the tenant's usual rent → **duplicate**, cancelled, never debt.
- Anything else (e.g. same amount but issued another day, which could be a correction) → **unclear**: left out of the balance and put under *Check* in *Needs attention* until someone decides. A billing mistake shouldn't become a reminder.

Every verdict shows its reasons, and a person can overrule it in one click. Settled ones are listed under *Handled by Rumli* and in the tenant's history. On the real data, Lars Kowalski's INV-0618 is a copy of INV-0617 (same 13,900, same day, he paid INV-0617 by number), so it's cancelled automatically and nobody has to look at it.

**D9. Small rules are constants, for now.**
Grace period 5 days, follow-up after 7 days, "emailed recently" means 5 days, final notice after 30 days or 2 reminders, pay by 7 days after the email. These are guesses, and they're questions for Sarah (see 6).

**D10. Stack.**
Next.js 15 (server components + server actions), TypeScript, SQLite with Drizzle (through libsql, which installs without a compiler, so `npm install` just works), Vitest. It's close to Rumli's stack, and moving to Postgres is a driver change. All the logic lives in `src/domain/` as plain functions with no framework, so it's easy to test and easy to move.

**D11. One page for everyone, and every action has a name.**
Sarah asked for a page "so Jonas sees it too". So Sarah and Jonas see the same facts: who wrote to whom, when, and what was said. The demo is signed in as Sarah (her photo top right), with no switch on screen: the page speaks to her ("Good morning, Sarah", "You · 13 Oct") and names Jonas where it's him. `?as=Jonas` signs a second tab in as Jonas, to show two people at once. **Everything a person does records who did it and when**: messages, but also placing a payment and deciding on an invoice (these were first recorded as "the team"; the name is what tells a colleague who to ask). Real accounts would set who's signed in; nothing else changes.

**D12. Live presence and the draft lock.**
Each open tab sends a small heartbeat every 3 seconds: who, which page, which tenant's draft is open, typing or not. The top bar shows "Jonas is on this page" and the team's photos with a green ring when online; the Overview's *Team activity* starts with what's live ("Jonas is writing to Karen · Now · Karen is locked for everyone else"). The draft lock is the same heartbeat: whoever opened the draft first holds it, and it goes when they send, close, stop sending heartbeats for 12 seconds (tab closed) or sit idle for 10 minutes. When anyone records something, open screens refresh by themselves (not while you're typing). Presence and locks live in the server's memory, not the database: they're not decisions, and they're stale after seconds. Trade-off: one server process only; with several, it would move to Redis or a websocket service. The send-time check (D6.3) reads the database, so it holds even if the lock is lost.

**D13. Rumli drafts the email; a person sends it.**
*Draft reminder* opens a panel with a ready email built only from the data (`src/domain/draft.ts`): the amount, each open invoice by number and month, how to pay (invoice number as the reference), and "Already paid? Just reply with the date and amount". It says *why* in a blue box ("42 days late, 20.400 DKK owed. No reminder yet. Paid late 8 of 12 months"). The tone is suggested: **Final notice** after 2 reminders or more than 30 days late, **Firm** after one reminder or for someone late most months, otherwise **Friendly**; a payment plan is offered by default when it's more than 30 days late. Changing tone or plan redrafts the text; anything can be edited. Nothing is invented: no fees, no legal steps, no dates other than "pay by" (7 days). English only for now; Danish is the obvious next step.

**D14. A batch for the easy ones.**
"Draft reminders for 31 tenants" steps through everyone who hasn't been contacted, has no payment to check and isn't locked by a colleague: *Send and next* or *Skip*. Next to the button it says who it leaves out and why ("Skips 24 tenants with a payment to check, Piotr (Jonas is writing)"). The batch is a URL (`?draft=batch&n=31&skip=…`), so it survives a reload. Each send is still checked one by one (D6).

**D15. The chart starts at 0.**
*Rent paid within 7 days of the due date* went from 82% to 43% in a year. The brief suggested an axis from 80%; the real values fall far below that, and a cut axis would exaggerate the drop anyway. Value labels sit on every bar (12 bars, few enough), the running month is lighter and labelled "Oct so far", and the SVG has a text summary for screen readers.

**D16. Comments are pinned to what they're about, like Figma.**
A free "note for Jonas" box on the tenant page didn't say what it referred to, whether it was a question, or whether it still applied. Comments now sit on the thing itself: every invoice, payment and email row has a pin (shown on hover; it stays visible with faces and a count once there's a thread). Clicking it opens the thread right under the row ("On Rent July · INV-0862"), with replies and *Resolve*; resolved threads fold away and can be reopened, and replying to one reopens it. The tenant page lists open threads with whose turn it is ("Waiting for you"), the late list shows "1 open comment" on the row, the Overview puts threads waiting on you at the top of *Needs your attention*, and comments show in *Team activity*. The thread open is in the URL (`?c=invoice:INV-0862`), so a link to it can be pasted to a colleague. Stored like every other decision: who, when, text, what it's pinned to, its thread, and who resolved it (`src/domain/comments.ts`, tested).

**D17. "Promised to pay" pauses chasing.**
Phone calls happen. The tenant page has "Piotr promised to pay? Pause chasing until [date]": the row shows "Promised to pay by 20 Oct", leaves the batch and *Needs your attention*, and comes back on its own that day. "Emailed outside Rumli? Log it" is now on every row, not only uncontacted ones, so a follow-up sent from Gmail still counts.

**D18. Rumli's brand, and a Rent overview.**
Colours, type and shapes come from the design tokens on rumli.com: warm cream ground, deep green-grey ink, a deep teal accent (`hsl(166 31% 30%)`), near-black pill buttons, 12px corners, Plus Jakarta Sans, and a serif for accents ("Good morning, *Sarah.*", like the site's hero). Rumli's serif is Nantes, a commercial font, so Newsreader stands in. Status tints are Rumli's brand gold, green, teal and salmon, darkened where they carry text. Chart colours are blue (paid on time, Rumli's brand blue darkened), amber (paid late) and brick (not paid yet). The first set, teal / gold / rust, passed the colour-blind check but only just (teal vs rust, ΔE 9.7 for red-green colour blindness), and the teal blurred into the app's accent; blue against orange is the pair that stays apart for every kind of colour blindness (worst pair now ΔE 18). The amber is under 3:1 on the cards, so those charts always show numbers, a legend and a table. **Rent** in the menu now opens a Rent overview (`/rent`): what was invoiced and collected this month, everything owed, October's 100 invoices split into paid on time / late / not yet (click a part of the bar, or its count, to list the tenants behind it: "Paid late · 5 tenants", each with the day they paid and how late; *Not paid yet* adds what's still owed and a link to chase them), the last 12 months the same way, who owes the most, and what the bank sent in the last 7 days and how each payment was placed. *Late rent* is the second tab.

**Out of scope, on purpose:** real accounts and auth (see D11); actually sending email (*Send and log* records it in Rumli and nothing leaves the demo; the Gmail API is next, see 10); bank integration; late fees and formal letters; owner reporting; editing rules in the UI.

**Left out of the design brief, for lack of data:** the brief's Overview also had tenant replies, maintenance and lease renewals. The challenge data is invoices and payments only, so those cards would be made up. They'd need: an inbox connection (replies threaded to the tenant, so "Karen replied: pays Friday" can pause chasing), Rumli's maintenance tickets, and lease end dates. Their menu items are shown, but disabled.

## 5. Trade-offs I'm aware of

- **On hold can be over-cautious.** An empty-reference 10,200 kr payment puts every tenant at 10,200 who owes money on hold. I chose a false "wait" over a false "you owe us".
- **"Today" is the last bank booking**, not the clock, because the data ends on 2026-10-13. The page presents that day as today, like a live tool ("Today, Tuesday 13 October", "Bank synced"), with no date picker on screen. To see follow-ups come back, add `?asOf=2026-10-21` to the URL.
- **Elimination by balance (D2.4) is an inference.** It's only used when a name already narrows it to a few tenants, and the match is labeled so it can be audited.
- **Undo is short.** Your own email can be undone for 10 minutes (the toast's *Undo*, or on the row), and a snooze any time. Payment decisions are upserts, so a wrong one can be overwritten, but there's no history view.

## 6. Questions I'd ask Sarah

**What "late" means**
1. When do you start chasing: the day after the due date, or after a grace period? (I guessed 5 days.)
2. The tenants who pay in halves: is that an agreement? Should the first half count as "on track"?
3. Lars has two March invoices. Is one a mistake, and who fixes billing errors?

**How you work**

4. When you can't tell who a payment is from, what do you do today?
5. What happens after the first email? A second one, a formal reminder, a call? After how long? (I guessed 7 days.)
6. Do you want fixed owners (a manager per building), or is one shared list with locks enough?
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

## 9. Redesign (after the 2-hour challenge)

What I built in the timebox is tagged [`timebox-2h`](../../tree/timebox-2h); `main` is the redesign that followed.

The first version answered "what should I do today?" with one long page of tables. The redesign follows a design brief for Rumli's *Late rent* screens, on the real challenge data (DKK, Copenhagen, October 2026, where the brief's samples were Swiss). The matching, ledger and queue logic and their tests are unchanged; new logic went into `src/domain/` with tests (`chase.ts`, `draft.ts`, `attention.ts`, `activity.ts`).

- **Rumli's look** (D18): cream, deep teal, pill buttons, Plus Jakarta Sans and a serif accent, from rumli.com's own tokens.
- **Where it lives.** A side menu of Rumli's areas (Overview, Properties, Tenants, Rent, Maintenance, Documents, Messages); only Overview and Rent are built, the rest are shown disabled. A breadcrumb and the team's presence sit at the top. Below 720px the menu becomes a row.
- **Overview** (`/`): "Good morning, Sarah", the date and "100 tenants across 12 streets". Four figures: October rent collected (with a bar), late tenants (amber, with what's outstanding and how many nobody has contacted), payments to check, and the share paid within 7 days. *Needs your attention* is five rows ranked by what's most likely to cost money (amount × days late; the payment checks rank by the biggest tenant they hold back), each with one action that opens the draft right there. *Team activity* starts with what's live, then emails sent and payments placed, then each day's bank sync ("3 payments matched automatically · 1 to check"). Then the 12-month chart (D15).
- **Late rent** (`/rent/late`): the batch button (D14), four tiles, the amber *Check before emailing* panel (D4), and *Who to chase* (D5) as a real table. How double emails are stopped (D6) isn't explained on the page: the lock, the log and the send-time check show themselves when they matter. Payments to check are one list, one line each: amount, date, the raw reference, and who it could be ("Could be Lars or Victor", with their faces), so all of them can be scanned at once. The first is open; any other opens in place. Opened, it says the evidence once ("2 late tenants owe exactly this amount and have paid without an invoice number before. Which one sent it?"), shows the tenants as a single choice with what tells them apart (open invoices, days late), and is confirmed with one *Place payment*; a clear match is one tenant and *Yes, it's Louise's*. "Not sure? Leave it: none of them will get a reminder until it's placed" sits beside *None of these*. Earlier versions were a two-column grid of cards (a box in a box in a box, uneven heights), first with "Could be Anna or Elena or 2 more" that hid half the tenants, then with an *It's Anna's* button per tenant that made every row look like the action. The tenant page uses the same list, all open. The ranking and phrasing live in `readCheck` (`src/domain/queue.ts`, tested).
- **Rent** (`/rent`, D18): the month's collection and the last 12 months as stacked bars, who owes most, and the bank's last 7 days. *Overview* and *Late rent* are tabs.
- **Tenant** (`/rent/late/T072`): what they owe and the oldest unpaid in days; "promised to pay? Pause chasing until …" (D17); any payment that might be theirs, first; the ledger (date, what, invoiced, paid, running balance, the raw bank reference in monospace, how each payment was matched); the chasing log, newest first, with the exact message; comments pinned to any of it (D16).
- **The drafting panel** (D13) slides in from the right on any page, as a URL (`?draft=T012`), so it survives a reload and the back button closes it. Green note: "Jonas sees that you're writing to Karen". Amber note if someone emailed in the last 5 days, with "Remind us on 20 Oct instead". After *Send and log*: a dark toast, "Sent to Karen Nowak and logged. Jonas can see it.", with *Undo*.
- **Status is never colour alone.** Chips always carry words ("Not contacted", "You · 13 Oct", "Jonas is writing"), and amber means one thing: look before you email. Red is only for "more than 30 days late", and it's bold as well as red. Text contrast is at least 4.5:1, every target is at least 44px, the filters and tone switch are buttons with `aria-pressed`, the panel is a `dialog` and the send-time question an `alertdialog`, and the toast is a `status`.
- **Real faces:** tenants, Sarah and Jonas have stand-in portraits from Unsplash (free licence, listed in `public/photos/CREDITS.txt`), not part of the challenge data. An unplaced transfer shows no face, because we don't know who sent it.
- **Email addresses:** the data has none, so the demo uses `firstname.lastname@example.com` (a reserved domain: nothing reaches a real person).
- **What was tried and dropped:** owners by street with a *My tenants* view (D7); a free "note for Jonas" box (replaced by pinned comments, D16); an explainer on the Late rent page of how double emails are stopped (the product should show it, not describe it); separate *Emailed by me* / *Emailed by Jonas* filters (now *Emailed*, then who); a team *Activity* tab (what a colleague did is on each tenant already, and what's live is in the top bar); Gmail drafts with a "Did it go out?" confirm (replaced by *Send and log*, which is honest only because nothing leaves the demo; with a real mail connection Rumli would send it itself).

## 9b. End-to-end review against the brief

Sarah's message had two failures: **she and Jonas emailed the same tenant two days apart**, and **that tenant had already paid**. She asked for a list with a tick box "so Jonas sees it too". I walked every path a person can take to an email and checked which guard stops each failure.

| Moment | What Sarah or Jonas sees | Stops "two emails" | Stops "already paid" |
|---|---|---|---|
| Monday, opens Rumli | Overview: late tenants, *payments to check*, *Needs your attention* (people who might have paid are left out of it), team activity | Activity shows who emailed whom | Payment checks come before reminders |
| Opens *Late rent* | Amber *Check before emailing* panel first; rows flagged "Possible payment found. Check above first." | Chips: "You · 13 Oct", "Jonas is writing to Karen now" | Flag on the row, secondary button, left out of the batch |
| Batch "Draft reminders for 31" | Only uncontacted, clean, unlocked tenants; the note says who's skipped and why | Locked and contacted tenants excluded | Possible payers excluded |
| Opens a draft (from anywhere) | Green lock note; amber "emailed recently"; amber "may already have paid" (new) | Lock: Jonas can't open it | Warning with "Check the payment first" (new) |
| Presses Send | One question if either applies, re-read from the database and the bank at that moment | Asked before a second email within 5 days | Asked before emailing someone who may have paid (new) |
| Emails from Gmail, or calls | "Emailed outside Rumli? Log it" on every row (new); "promised to pay? Pause" (new) | Logged like any other email | Paused tenants leave the list until the date |
| Needs to ask Jonas something | A comment pinned to the invoice or payment (new); Jonas sees it on the row, the tenant and his Overview | The question and the answer sit on the thing itself | "Did he pay this one in cash?" is asked where the payment is |
| The tenant pays | Gone from every list on the next bank sync | | Balances are recomputed, never stored |

**Gaps found and fixed in this pass:** (1) a draft opened from the Overview or the tenant page didn't warn about a possible payment, and Send didn't check the bank; now both do (D6). (2) After the first email there was no way to log an outside email, so a Gmail follow-up was invisible to Jonas; "Log it" is on every row now (D17). (3) A promise to pay had nowhere to go except a free note; now it pauses chasing with a date (D17). (4) Notes didn't say what they were about or whether they were answered; comments are pinned and resolvable (D16).

**Gaps left, on purpose:** tenant replies aren't read (no mailbox in the data), so "I paid on Friday" by email still needs a person to pause or comment; a phone call is logged as "emailed outside Rumli" rather than as a call; comments notify only inside Rumli (no email or Slack); locks and presence live in one server's memory (D12).

## 10. What I'd do next

1. **Talk to Sarah** with the questions above, then tune the grace and follow-up rules.
2. **Send for real, and read replies.** Connect Rumli's mail (Gmail API or similar) so *Send and log* sends, in Danish or English, and replies land on the tenant ("pays Friday" snoozes chasing until then).
3. **Fix references at the source:** an FI-kort (+71) code on every invoice, or Betalingsservice, starting with the ~15 tenants who type names. This removes most of section 1 of the queue.
4. **Escalation path** after a final notice (Piotr, 4 months): a call, a payment plan agreed in writing, or a formal demand, as its own step rather than another email.
5. **Bank feed** instead of a weekly export, so the queue is right every morning.
6. **Postgres + real auth**, with an audit history of decisions.

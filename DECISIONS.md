# DECISIONS.md — Late rent

> Status: **draft**. Decisions marked *Proposed* get confirmed or changed while building.

## 1. What Sarah asked vs. what went wrong

Sarah asked for: *a page with the late tenants where I can tick the ones I've emailed, so Jonas sees it too.*

Her message describes **two** failures:

| Failure | Cause | Fixed by her ask? |
|---|---|---|
| She and Jonas emailed the same tenant two days apart | No shared record of who contacted whom | Yes |
| That tenant had **already paid** | The weekly "who hasn't paid" list was wrong | **No** |

A shared tick box on top of a wrong list just lets two people send the wrong email faster. The second failure is the one that hurt the tenant relationship, so **I treat correctness of the list as the core of the feature, and the shared tick as the smaller part.**

## 2. What the data says

1,201 invoices and 1,256 payments for 100 tenants, Nov 2025 – Oct 2026. Last bank booking: **2026-10-13**.

- **89% of payments are easy.** 1,117 carry the exact invoice ID as reference.
- **11% are free text** (139 payments): `Kasper`, `Karen Nowak`, `husleje schmidt`, `2026-02 rent`, `rent`, or empty (8).
  - 73 can be matched uniquely by name + amount.
  - 12 match a name, but more than one tenant fits (7 Magnuses, 6 Andersens, 13 tenants pay exactly 10,200).
  - 52 have no name at all, so only the amount is usable, and that is ambiguous.
  - 2 match no tenant's rent at all (3,600 = half of a 7,200 rent).
- **Split payments:** 7 tenants pay every month in two halves. 14 invoices have only half paid.
- **Duplicate invoice:** Lars Kowalski (T052) has two invoices for March 2026 (INV-0617, INV-0618) and paid one. A naive tool flags him late forever.
- **Lateness is concentrated, not random:** 22 tenants account for every late payment, each late 8+ months out of 12. 78 tenants were never late.
- Late payments usually land **5–10 days after the due date**, which is right around Sarah's Monday run.
- Some tenants pay before the invoice is issued (prepayment).

## 3. Hypotheses behind the ask, challenged

| # | Hypothesis implied by the ask | Challenge | Verdict |
|---|---|---|---|
| H1 | The problem is coordination | The angry tenant had paid. The list was wrong before anyone split it. | **Partly false.** Accuracy comes first. |
| H2 | "Late" = invoice with no payment found | 11% of payments have free-text references, and splits/duplicates exist. Many "unpaid" invoices are actually paid. | **False.** Needs a matcher + a human check for what it can't match. |
| H3 | The tool can always decide who is late | 64 payments can't be matched safely by machine. Guessing reproduces Sarah's bug. | **False.** Add a third state: *needs check*. |
| H4 | A tick per tenant is enough | A tick has no lifecycle: when does it reset? Next month? When they pay? And it says nothing about *when* or *who*. | **Weak.** Use a contact log (who, when, note) tied to the current overdue balance. |
| H5 | A list rebuilt every Monday is fine | Payments arrive daily, mostly 5–10 days late. A Monday snapshot can be days stale by Wednesday, and that's how false reminders happen. | **Weak.** Status is computed live from the latest bank data, with a visible "as of" date. |
| H6 | Splitting the list each week is the right way to share work | The same ~22 tenants are late every month. A weekly split gives each tenant a different person each time. | **Weak.** Stable owner per tenant (assign once), with the tick as a fallback. |
| H7 | Late tenants are random | 22 chronic late payers, 78 never late. | **False.** The job is managing ~22 relationships plus resolving unmatched payments. |
| H8 | A human has to write each email | Competitors send templated reminders on a schedule and log them automatically. | **Out of scope for 2h**, but the obvious next step. |
| H9 | The fix belongs in this page | Root cause is free-text references. Danish FI-kort (+71) or Betalingsservice put a machine-readable ID on every payment. | **True for 2h, false long term.** Fix it at the source. |

## 4. Decisions

### D1. Build a ledger, not a list — *Proposed*
For each tenant: `owed = Σ invoices due − Σ allocated payments`. The late list is a *view* of that, computed on request, never stored. That way it can't go stale.

### D2. Matching in tiers, never guess — *Proposed*
1. Reference contains a known invoice ID → match.
2. Reference names a tenant (name tokens) **and** amount fits their rent → match, if exactly one tenant fits.
3. Amount-only or ambiguous name → **suggest** candidates, don't match.
4. Nothing fits → unmatched.

Every match records *how* it was made (`exact`, `name+amount`, `manual`) so a person can check it.

### D3. Three states, not two — *Proposed*
- **Late** — overdue balance and no unmatched payment could plausibly be theirs. Safe to email.
- **Needs check** — overdue, **but** an unmatched payment could be theirs. Don't email until someone confirms.
- **OK / partly paid** — show the remaining amount for partial payments.

This is the state that would have prevented "she'd already paid".

### D4. Contact log instead of a checkbox — *Proposed*
"Mark as emailed" writes `{tenant, who, when, note}`. The row shows *"Jonas emailed 3 days ago"*. A new contact is warned against within N days of the last one. History is kept for when it escalates.

### D5. "Today" = last bank booking — *Proposed*
The data ends 2026-10-13. Default "as of" date = latest bank booking. The page always shows it, so nobody acts on old data without knowing.

### D6. Flag suspicious invoices — *Proposed*
Two invoices for the same tenant and period are flagged as a *possible duplicate* and kept out of the late amount until someone confirms. Billing errors shouldn't turn into reminders.

### D7. Stack — *Proposed*
TypeScript, Next.js, SQLite via Drizzle. Close to Rumli's stack (Next.js / Drizzle / Postgres), and runs with one command. Postgres in production is a config change.

### D8. Out of scope (deliberately)
Auth (a "who are you" picker for Sarah/Jonas), sending emails, bank integration, late fees/reminder letters, owner reporting.

## 5. Questions I'd ask Sarah

**What "late" means**
1. When do you start chasing: the day after the due date, or after a grace period?
2. The tenants who pay in two halves: is that an agreement? Should the first half count as "on track"?
3. Lars has two March invoices. Is one a mistake? Who fixes billing errors?

**How you work today**

4. When you can't tell who a payment is from, what do you do?
5. What happens after the first email? A second one, a formal reminder, a call? After how long?
6. Would a fixed owner per tenant work for you and Jonas, instead of splitting the list weekly?
7. Where do you send emails from, and would you want the tool to send them?

**Data and success**

8. Which bank, and what format is the export? Could we connect to it directly?
9. Do you offer FI-kort or Betalingsservice? Could the ~15 tenants who type names be moved to it?
10. What would make next Monday a success: no false reminders, no double emails, time saved?

## 6. Benchmark: how others solve it

| Product | What it does | Lesson for us |
|---|---|---|
| AppFolio Bank Feed | Auto-matches most bank transactions; suggests matches for the rest | Auto-match the easy cases, show suggestions for the rest |
| Street (UK) | Live arrears dashboard; rent allocated by reference; reminders sent from the table and logged | The list and the action live together; every chase is recorded |
| Arthur Online (UK) | Automated late-rent emails at 7 / 14 / 21 days, can be turned off per tenancy | Escalation is a schedule, not a weekly manual pass |
| Console Cloud / Reapit (AU) | Arrears workflow built around "manage by exception" | Humans only see the outliers |
| Chaser (Xero app) | Stops chasing on payment; can pause on "promise to pay"; warns that batch-synced data causes false reminders | Freshness of payment data is a correctness issue |
| Dinero, eindom, Boligflow (DK) | FI-kort codes and Betalingsservice for rent, so payments arrive with a machine-readable ID | Prevent the matching problem at the source |
| BoligPortal (DK) | Rent via bank transfer, but says it can't verify if the tenant paid | Shows the gap: bank transfer without reconciliation |

**What I take from them:** match automatically and queue exceptions, chase from the list and log it automatically, stop the moment money arrives, and remove free-text references at the source.

## 7. How I used AI
*(to fill in at the end)*

## 8. What I'd do next
*(to fill in at the end)*

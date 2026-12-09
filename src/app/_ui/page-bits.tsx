import type { LateRow } from "@/domain/chase";
import { recentContact } from "@/domain/chase";
import { draftFacts, fmtAmount, planByDefault, suggestTone, whyDraft } from "@/domain/draft";
import { addDays } from "@/domain/ledger";
import { DEFAULT_RULES, type Contact, type PaymentCheck } from "@/domain/queue";
import type { Snooze } from "@/domain/chase";
import { buttonVariants } from "@/components/ui/button";
import { undoContact, unsnooze } from "../actions";
import { DraftPanel, type DraftPanelProps } from "./draft-panel";
import { Toast } from "./toast";
import { Ret } from "./chase";
import { day, tenantEmail, tenantHref, url, type Ctx } from "./ctx";

/**
 * The drafting panel for one tenant, or for the batch ("Draft reminders for N tenants":
 * everyone not contacted, without a payment to check, not locked by a colleague).
 * The batch lives in the URL: `draft=batch&n=31&skip=T004,T019`.
 */
export function Drafting(props: {
  ctx: Ctx;
  q: Record<string, string | undefined>;
  path: string;
  rows: LateRow[];
  batch: LateRow[];
  contacts: Contact[];
  checks: PaymentCheck[];
}) {
  const { ctx, q, path, rows, batch, contacts, checks } = props;
  if (!q.draft) return null;
  const keep = { f: q.f, by: q.by };
  const closeHref = url(ctx, path, keep);
  let row: LateRow | undefined;
  let step: DraftPanelProps["step"] = null;
  let skipHref: string | null = null;
  let nextHref: string | null = null;
  if (q.draft === "batch") {
    const skip = (q.skip ?? "").split(",").filter(Boolean);
    const left = batch.filter((r) => !skip.includes(r.ledger.tenant.id));
    const n = Number(q.n) || batch.length;
    row = left[0];
    if (!row) return null;
    step = { i: Math.min(n, n - left.length + 1), n };
    const batchHref = (s: string[]) => url(ctx, path, { ...keep, draft: "batch", n: String(n), skip: s.join(",") || undefined });
    skipHref = left.length > 1 ? batchHref([...skip, row.ledger.tenant.id]) : closeHref;
    nextHref = left.length > 1 ? batchHref(skip) : null;
  } else {
    row = rows.find((r) => r.ledger.tenant.id === q.draft);
    if (!row) return null;
  }
  const l = row.ledger;
  const facts = draftFacts(l, row.contacts.length, row.last?.on ?? null, ctx.asOf);
  const recent = recentContact(l.tenant.id, contacts, ctx.asOf);
  const until = recent ? addDays(recent.on, DEFAULT_RULES.followUpAfterDays) : null;
  const here = url(ctx, path, { ...keep, draft: q.draft, n: q.n, skip: q.skip });
  const maybe = checks.find((c) => c.suggestions.some((s) => s.tenant.id === l.tenant.id));
  return (
    <DraftPanel
      key={l.tenant.id}
      me={ctx.me}
      colleague={ctx.colleague}
      tenant={{ id: l.tenant.id, name: l.tenant.name, first: l.tenant.name.split(" ")[0], email: tenantEmail(l.tenant.name) }}
      facts={facts}
      suggested={suggestTone(facts)}
      plan={planByDefault(facts)}
      why={whyDraft(facts)}
      recent={recent && until ? { by: recent.by === ctx.me ? "You" : recent.by, on: recent.on, daysAgo: recent.daysAgo, until, untilLabel: day(until) } : null}
      possible={
        maybe
          ? { amount: fmtAmount(maybe.payment.amount), on: day(maybe.payment.booked_at), reference: maybe.payment.reference, checkHref: tenantHref(ctx, l.tenant.id) }
          : null
      }
      lockedBy={row.lock?.by ?? null}
      kind={row.last ? "Follow-up" : "Reminder"}
      step={step}
      here={here}
      closeHref={closeHref}
      skipHref={skipHref}
      nextHref={nextHref}
    />
  );
}

/** After an action: the toast, with Undo where it can be undone. */
export function Toasts(props: { ctx: Ctx; q: Record<string, string | undefined>; path: string; contacts: Contact[]; snoozes: Snooze[]; name: (id: string) => string }) {
  const { ctx, q, path, contacts, snoozes, name } = props;
  const keep = { f: q.f, by: q.by, draft: q.draft, n: q.n, skip: q.skip };
  const dismiss = url(ctx, path, keep);
  const here = url(ctx, path, { ...keep, sent: q.sent, snoozed: q.snoozed });
  const undo = "rounded-[10px] px-3 min-h-11 text-sm font-semibold text-white underline-offset-4 hover:underline";
  if (q.sent) {
    const c = contacts.find((x) => String(x.id) === q.sent);
    if (!c) return null;
    const text = c.channel === "manual" ? `Logged: you emailed ${name(c.tenantId)} outside Rumli. ${ctx.colleague} can see it.` : `Sent to ${name(c.tenantId)} and logged. ${ctx.colleague} can see it.`;
    return (
      <Toast top={!!q.draft} text={text} dismissHref={dismiss}>
        {c.by === ctx.me && (
          <form action={undoContact}>
            <Ret here={here} />
            <input type="hidden" name="id" value={c.id} />
            <button className={undo}>Undo</button>
          </form>
        )}
      </Toast>
    );
  }
  if (q.snoozed) {
    const s = snoozes.find((x) => x.tenantId === q.snoozed);
    if (!s) return null;
    return (
      <Toast top={!!q.draft} text={`${name(s.tenantId)}: ${s.label.toLowerCase()}. Off the list until then.`} dismissHref={dismiss}>
        <form action={unsnooze}>
          <Ret here={here} />
          <input type="hidden" name="tenantId" value={s.tenantId} />
          <button className={undo}>Undo</button>
        </form>
      </Toast>
    );
  }
  if (q.notice) return <Toast top={!!q.draft} text={q.notice} dismissHref={dismiss} />;
  return null;
}

export { buttonVariants };

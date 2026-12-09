import Link from "next/link";
import { Lock, Sparkles } from "lucide-react";
import type { LateRow } from "@/domain/chase";
import { TONE_LABEL } from "@/domain/draft";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { logManual, undoContact, unsnooze } from "../actions";
import { day, type Ctx } from "./ctx";

/** Hidden inputs every form carries: where to come back to. */
export function Ret({ here }: { here: string }) {
  return <input type="hidden" name="ret" value={here} />;
}

const CHIP = {
  warn: "bg-warn text-warn-ink",
  ok: "bg-ok text-ok-ink",
  me: "bg-me text-ai-ink",
  peer: "bg-peer text-peer-ink",
};

export function Chip({ tone, children, className }: { tone: keyof typeof CHIP; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium whitespace-nowrap", CHIP[tone], className)}>
      {children}
    </span>
  );
}

const minutesAgo = (since: number) => Math.max(1, Math.round((Date.now() - since) / 60_000));
const mine = (r: LateRow, ctx: Ctx) => r.last?.by === ctx.me;
/** Your own email, sent in the last 10 minutes: it can still be undone. */
export const undoable = (r: LateRow, ctx: Ctx) =>
  mine(r, ctx) && !!r.last?.createdAt && Date.now() - Date.parse(r.last.createdAt) < 10 * 60_000;

function how(r: LateRow) {
  const c = r.last!;
  if (c.channel === "manual") return "Logged by hand";
  return `${c.tone ? `${TONE_LABEL[c.tone]} reminder` : "Reminder"} · sent from Rumli, logged automatically`;
}

/** The Chasing cell: a chip that says where it stands (always in words), and one line of history. */
export function ChaseStatus({ row: r, ctx }: { row: LateRow; ctx: Ctx }) {
  const first = r.ledger.tenant.name.split(" ")[0];
  let chip: React.ReactNode;
  let line: string | null = null;
  if (r.state === "locked") {
    chip = (
      <Chip tone="ok">
        <span className="size-1.5 animate-pulse rounded-full bg-ok-dot" aria-hidden />
        {r.lock!.by} is writing to {first} now
      </Chip>
    );
    line = `Drafting a reminder · opened ${minutesAgo(r.lock!.since)} min ago`;
  } else if (r.state === "snoozed") {
    chip = <Chip tone="ok">{r.snooze!.label}</Chip>;
    line = r.last ? `Last email: ${r.last.by === ctx.me ? "you" : r.last.by}, ${day(r.last.on)}` : `Snoozed by ${r.snooze!.by === ctx.me ? "you" : r.snooze!.by}`;
  } else if (r.state === "contacted") {
    chip = mine(r, ctx) ? <Chip tone="me">You · {day(r.last!.on)}</Chip> : <Chip tone="peer">{r.last!.by} · {day(r.last!.on)}</Chip>;
    line = how(r) + (r.contacts.length > 1 ? ` · ${r.contacts.length} emails so far` : "");
  } else {
    chip = <Chip tone="warn">Not contacted</Chip>;
    if (r.inGrace) line = "Within the grace period: transfers can take a few days";
  }
  return (
    <div className="flex flex-col items-start gap-1">
      {chip}
      {line && <span className="text-[13px] text-muted">{line}</span>}
    </div>
  );
}

/** The one action for this tenant, depending on where they stand. */
export function ChaseAction(props: { row: LateRow; ctx: Ctx; here: string; draftHref: string; align?: "end" | "start" }) {
  const { row: r, ctx, here, draftHref, align = "end" } = props;
  const box = cn("flex flex-col gap-0.5", align === "end" ? "items-end" : "items-start");
  if (r.state === "locked") {
    return (
      <div className={box}>
        <button type="button" disabled className={buttonVariants({ variant: "locked" })}>
          <Lock aria-hidden /> {r.lock!.by} is on it
        </button>
      </div>
    );
  }
  if (r.state === "snoozed") {
    return (
      <form action={unsnooze} className={box}>
        <Ret here={here} />
        <input type="hidden" name="tenantId" value={r.ledger.tenant.id} />
        <button className={buttonVariants({ variant: "secondary" })}>Undo</button>
      </form>
    );
  }
  if (r.state === "contacted") {
    if (undoable(r, ctx)) {
      return (
        <form action={undoContact} className={box}>
          <Ret here={here} />
          <input type="hidden" name="id" value={r.last!.id} />
          <button className={buttonVariants({ variant: "secondary" })}>Undo</button>
        </form>
      );
    }
    return (
      <div className={box}>
        <Link href={draftHref} scroll={false} className={buttonVariants({ variant: "secondary" })}>
          Draft follow-up
        </Link>
        <LogIt r={r} here={here} />
      </div>
    );
  }
  return (
    <div className={box}>
      <Link href={draftHref} scroll={false} className={buttonVariants({ variant: r.possiblePayment ? "secondary" : "primary" })}>
        <Sparkles aria-hidden /> Draft reminder
      </Link>
      <LogIt r={r} here={here} />
    </div>
  );
}

/** An email sent from Gmail, or a call: one click puts it in the log, so nobody chases twice. */
function LogIt({ r, here }: { r: LateRow; here: string }) {
  return (
    <form action={logManual}>
      <Ret here={here} />
      <input type="hidden" name="tenantId" value={r.ledger.tenant.id} />
      <button className="min-h-11 whitespace-nowrap text-[13px] text-muted underline-offset-4 hover:text-ink hover:underline">Emailed outside Rumli? Log it</button>
    </form>
  );
}

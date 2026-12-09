"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Lock, Send, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { draftReminder, fmtAmount, TONE_LABEL, type DraftFacts } from "@/domain/draft";
import type { Tone } from "@/domain/queue";
import { sendReminder, snooze, type SendState } from "../actions";
import { useDraftLock } from "./presence";

export type DraftPanelProps = {
  me: string;
  colleague: string;
  tenant: { id: string; name: string; first: string; email: string };
  facts: DraftFacts;
  suggested: Tone;
  plan: boolean;
  why: string[];
  /** Someone emailed this tenant less than 5 days ago. */
  recent: { by: string; on: string; daysAgo: number; until: string; untilLabel: string } | null;
  /** A payment Rumli couldn't place that might be this tenant's: check it before emailing. */
  possible: { amount: string; on: string; reference: string; checkHref: string } | null;
  /** A colleague already holds the draft (from the server, at render). */
  lockedBy: string | null;
  kind: "Reminder" | "Follow-up";
  /** Batch: "Reminder 2 of 4". */
  step: { i: number; n: number } | null;
  here: string;
  closeHref: string;
  skipHref: string | null;
  nextHref: string | null;
};

const fmtLong = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

/**
 * The drafting panel. Opening it takes the lock on the tenant (Jonas sees "Sarah is writing
 * to Karen now" and can't open a draft). The text is drafted from the data and can be
 * edited freely; changing tone or the payment plan redrafts it. Nothing is sent until the
 * person presses Send, and the server checks the log once more at that moment.
 */
export function DraftPanel(p: DraftPanelProps) {
  const router = useRouter();
  const liveLock = useDraftLock(p.tenant.id, p.tenant.name);
  const lockedBy = liveLock ?? p.lockedBy;
  const [tone, setTone] = useState<Tone>(p.suggested);
  const [plan, setPlan] = useState(p.plan);
  const drafted = useMemo(() => draftReminder(p.facts, { tone, plan, user: p.me }), [p.facts, tone, plan, p.me]);
  const [subject, setSubject] = useState(drafted.subject);
  const [body, setBody] = useState(drafted.body);
  // Manual edits stay until tone or plan changes; then the text is redrafted.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setSubject(drafted.subject);
    setBody(drafted.body);
  }, [drafted]);

  const [state, action, pending] = useActionState<SendState, FormData>(sendReminder, {});
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && router.push(p.closeHref, { scroll: false });
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [p.closeHref, router]);

  const send = p.nextHref ? "Send and next" : "Send and log";
  const title = `${p.tenant.name} · ${fmtAmount(p.facts.overdue)}`;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <Link href={p.closeHref} scroll={false} aria-label="Close the draft" tabIndex={-1} className="absolute inset-0 bg-ink/30" />
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="draft-title"
        className="relative flex h-full w-full max-w-[600px] flex-col bg-surface shadow-[0_0_40px_rgba(23,24,27,0.18)]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-line px-6 py-4">
          <div>
            <div className="text-[13px] font-medium text-muted">{p.step ? `${p.kind} ${p.step.i} of ${p.step.n}` : p.kind}</div>
            <h2 id="draft-title" className="display text-[22px]">{title}</h2>
          </div>
          <Link href={p.closeHref} scroll={false} aria-label="Close" className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-ground hover:text-ink">
            <X className="size-5" aria-hidden />
          </Link>
        </header>

        {p.recent && (
          // Its own form (forms can't nest): the button above submits it via form="snooze-form".
          <form id="snooze-form" action={snooze} hidden>
            <input type="hidden" name="ret" value={p.here} />
            <input type="hidden" name="tenantId" value={p.tenant.id} />
            <input type="hidden" name="until" value={p.recent.until} />
            <input type="hidden" name="label" value={`Follow up on ${p.recent.untilLabel}`} />
            {p.nextHref && <input type="hidden" name="next" value={p.nextHref} />}
          </form>
        )}
        <form action={action} className="flex min-h-0 flex-1 flex-col">
          <input type="hidden" name="ret" value={p.here} />
          <input type="hidden" name="tenantId" value={p.tenant.id} />
          <input type="hidden" name="tone" value={tone} />
          {p.nextHref && <input type="hidden" name="next" value={p.nextHref} />}

          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            {lockedBy ? (
              <p role="status" className="flex gap-2 rounded-[10px] border border-warn-line bg-warn-panel px-3 py-2.5 text-sm text-warn-text">
                <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  <b className="font-semibold">{lockedBy} is already writing to {p.tenant.first}.</b> You can read this draft, but sending is
                  blocked until {lockedBy} sends or closes theirs.
                </span>
              </p>
            ) : (
              <p className="flex gap-2 rounded-[10px] bg-ok px-3 py-2.5 text-sm text-ok-ink">
                <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  {p.colleague} sees that you&apos;re writing to {p.tenant.first}. Nobody else can open a draft for {p.tenant.first} until you send or
                  close this.
                </span>
              </p>
            )}

            {p.recent && (
              <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-warn-line bg-warn-panel px-3 py-2.5 text-sm text-warn-text">
                <AlertTriangle className="size-4 shrink-0 text-warn-ink" aria-hidden />
                <span className="min-w-0 flex-1">
                  {p.recent.by} emailed {p.tenant.first} {p.recent.daysAgo === 0 ? "today" : `${p.recent.daysAgo} ${p.recent.daysAgo === 1 ? "day" : "days"} ago`}.
                  Giving it until {p.recent.untilLabel} avoids a second email so soon.
                </span>
                <button form="snooze-form" className={buttonVariants({ variant: "secondary", size: "sm" })}>
                  Remind us on {p.recent.untilLabel} instead
                </button>
              </div>
            )}

            {p.possible && (
              <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-warn-line bg-warn-panel px-3 py-2.5 text-sm text-warn-text">
                <AlertTriangle className="size-4 shrink-0 text-warn-ink" aria-hidden />
                <span className="min-w-0 flex-1">
                  <b className="font-semibold">{p.tenant.first} may already have paid.</b> A {p.possible.amount} transfer on {p.possible.on} (
                  {p.possible.reference ? <code className="font-mono">&ldquo;{p.possible.reference}&rdquo;</code> : "no reference"}) could be theirs.
                </span>
                <Link href={p.possible.checkHref} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                  Check the payment first
                </Link>
              </div>
            )}

            <section aria-labelledby="why-title" className="rounded-[10px] bg-ai px-4 py-3 text-sm text-ai-ink">
              <h3 id="why-title" className="flex items-center gap-1.5 font-semibold">
                <Sparkles className="size-4" aria-hidden /> Why this draft
              </h3>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                {p.why.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </section>

            <fieldset>
              <legend className="mb-1.5 text-[13px] font-medium text-muted">Tone</legend>
              <div className="grid grid-cols-3 gap-1 rounded-[12px] bg-ground p-1">
                {(["friendly", "firm", "final"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={tone === t}
                    onClick={() => setTone(t)}
                    className={cn(
                      "min-h-11 rounded-[9px] px-2 py-1 text-sm leading-tight transition-colors",
                      tone === t ? "bg-surface font-semibold text-ink shadow-[0_0_0_1px_var(--line)]" : "text-muted hover:text-ink",
                    )}
                  >
                    {TONE_LABEL[t]}
                    {t === p.suggested && <span className="block text-[12px] font-normal text-muted sm:inline sm:text-sm"><span className="hidden sm:inline"> · </span>suggested</span>}
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="flex min-h-11 items-center gap-2.5 text-sm">
              <input type="checkbox" checked={plan} onChange={(e) => setPlan(e.target.checked)} className="size-4 accent-accent" />
              Offer a payment plan
            </label>

            <div className="text-sm">
              <span className="text-muted">To:</span> {p.tenant.name} &lt;{p.tenant.email}&gt;
            </div>
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-medium text-muted">Subject</span>
              <input
                name="subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                data-autofocus
                className="min-h-11 w-full rounded-[10px] border border-line px-3 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-medium text-muted">Message</span>
              <Textarea name="body" rows={15} value={body} onChange={(e) => setBody(e.target.value)} />
            </label>
            <p className="flex items-center gap-1.5 text-[13px] text-muted">
              <Sparkles className="size-3.5" aria-hidden /> Drafted from the invoice, bank data and chasing history. Edit anything before sending.
            </p>
          </div>

          <footer className="border-t border-line px-6 py-4">
            {state.error && (
              <p role="alert" className="mb-3 rounded-[10px] bg-warn-panel px-3 py-2 text-sm text-warn-text">
                {state.error}
              </p>
            )}
            {state.confirm ? (
              <div role="alertdialog" aria-labelledby="check-text" className="rounded-[10px] border border-warn-line bg-warn-panel p-3 text-sm text-warn-text">
                <div id="check-text" className="space-y-1.5">
                  {state.confirm.payment && (
                    <p>
                      <b className="font-semibold">{p.tenant.first} may already have paid.</b> A {fmtAmount(state.confirm.payment.amount)} transfer on{" "}
                      {fmtLong(state.confirm.payment.bookedAt)} could be theirs, and Rumli hasn&apos;t been able to place it.
                    </p>
                  )}
                  {state.confirm.recent && (
                    <p>
                      <b className="font-semibold">
                        {state.confirm.recent.by} emailed {p.tenant.first} on {fmtLong(state.confirm.recent.on)}.
                      </b>{" "}
                      That was{" "}
                      {state.confirm.recent.daysAgo === 0
                        ? "today"
                        : `${state.confirm.recent.daysAgo} ${state.confirm.recent.daysAgo === 1 ? "day" : "days"} ago`}
                      . A second email this soon can feel like pressure.
                    </p>
                  )}
                  <p>Send this one anyway?</p>
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <Link href={p.closeHref} scroll={false} className={buttonVariants({ variant: "secondary" })}>
                    Don&apos;t send
                  </Link>
                  <Button name="confirm" value="1" variant="dark" disabled={pending}>
                    <Send aria-hidden /> Send anyway
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  <Link href={p.closeHref} scroll={false} className={buttonVariants({ variant: "ghost" })}>
                    Cancel
                  </Link>
                  {p.skipHref && (
                    <Link href={p.skipHref} scroll={false} className={buttonVariants({ variant: "secondary" })}>
                      Skip
                    </Link>
                  )}
                </div>
                <Button disabled={pending || !!lockedBy}>
                  <Send aria-hidden /> {pending ? "Sending…" : send}
                </Button>
              </div>
            )}
          </footer>
        </form>
      </div>
    </div>
  );
}

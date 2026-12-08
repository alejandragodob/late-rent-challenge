import Link from "next/link";
import { Banknote, CopyX, FileCheck, Mail, Sparkles } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import type { ActivityDay, ActivityEvent } from "@/domain/activity";
import { cn, fmtDate, kr } from "@/lib/utils";
import { daysBetween } from "@/domain/ledger";
import { href, type Nav } from "./nav";
import { TenantAvatar } from "./tenant-avatar";
import { LiveNow } from "./presence";
import { METHOD } from "./overview";

/**
 * Who did what: what colleagues sent and decided, newest first, and what Rumli did by
 * itself. Click a row to open the tenant. Colleagues working right now are on top, live.
 */
export function ActivityList(props: {
  nav: Nav;
  days: ActivityDay[];
  me: string;
  asOf: string;
  name: (tenantId: string) => string;
}) {
  const { nav, days, me, asOf, name } = props;
  const you = (by: string) => (by === me ? "You" : by);
  const people = days.flatMap((d) => d.events).filter((e) => e.by !== "Rumli");

  return (
    <div className="mb-3 flex w-[26rem] shrink-0 flex-col overflow-hidden rounded-2xl border border-border bg-background">
      <div className="border-b border-border px-5 pt-5 pb-4">
        <h1 className="text-lg">Activity</h1>
        <p className="text-xs text-muted-foreground">What the team sent and decided, and what Rumli did</p>
      </div>
      <LiveNow />
      <ul className="flex-1 overflow-y-auto">
        {people.length === 0 && (
          <li className="border-b border-border/70 px-5 py-4 text-sm text-muted-foreground">
            Nobody has written or decided anything yet. It shows here the moment they do.
          </li>
        )}
        {days.map((d) => {
          const team = d.events.filter((e) => e.by !== "Rumli");
          const rumli = d.events.filter((e) => e.by === "Rumli");
          return (
            <li key={d.date}>
              <div className="sticky top-0 z-[1] border-b border-border/70 bg-background/95 px-5 pt-4 pb-2 backdrop-blur">
                <span className="eyebrow">{dayLabel(d.date, asOf)}</span>
              </div>
              <ul>
                {team.map((e, i) => (
                  <PersonRow key={i} e={e} nav={nav} you={you} name={name} />
                ))}
                {rumli.length > 0 && <RumliRow events={rumli} nav={nav} name={name} />}
              </ul>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PersonRow(props: { e: ActivityEvent; nav: Nav; you: (by: string) => string; name: (id: string) => string }) {
  const { e, nav, you, name } = props;
  if (e.by === "Rumli" || !("at" in e)) return null;
  const tenantId = e.tenantId;
  const time = e.at.includes("T") ? new Date(e.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
  const what =
    e.kind === "message" ? (
      <>wrote to <b className="font-normal text-foreground">{name(e.tenantId)}</b></>
    ) : e.kind === "placed" ? (
      e.tenantId ? (
        <>placed {kr(e.payment.amount)} on <b className="font-normal text-foreground">{name(e.tenantId)}</b></>
      ) : (
        <>marked {kr(e.payment.amount)} from {fmtDate(e.payment.booked_at)} as not rent</>
      )
    ) : e.kind === "invoice" ? (
      <>
        {e.verdict === "duplicate" ? "cancelled a copy of" : "kept"} {name(e.tenantId)}&apos;s invoice {e.invoiceId}
      </>
    ) : null;
  const detail =
    e.kind === "message" && e.note
      ? snippet(e.note)
      : e.kind === "placed"
        ? `“${e.payment.reference || "no reference"}” · ${fmtDate(e.payment.booked_at)}`
        : null;
  const Icon = e.kind === "message" ? Mail : e.kind === "placed" ? Banknote : FileCheck;
  const selected = !!tenantId && tenantId === nav.tenant;

  const body = (
    <>
      <span className="relative shrink-0">
        <Avatar name={e.by} size={34} />
        <span className="absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full bg-background ring-1 ring-border">
          <Icon className="size-2.5 text-muted-foreground" />
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2 text-sm">
          <span className="min-w-0 text-muted-foreground">
            <span className="text-foreground">{you(e.by)}</span> {what}
          </span>
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{time}</span>
        </span>
        {detail && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{detail}</span>}
      </span>
    </>
  );
  const cls = cn("flex gap-3 border-b border-border/70 px-5 py-3.5 transition-colors", selected ? "bg-raised" : "hover:bg-raised/50");
  return (
    <li>
      {tenantId ? (
        <Link href={href(nav, { tenant: tenantId, payment: undefined, invoice: undefined })} className={cls}>
          {body}
        </Link>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </li>
  );
}

/** Rumli's own work for a day, folded into one line: it's routine, the team's actions are what matter. */
function RumliRow({ events, nav, name }: { events: ActivityEvent[]; nav: Nav; name: (id: string) => string }) {
  const matched = events.filter((e) => e.kind === "matched");
  const cancelled = events.filter((e) => e.kind === "cancelled");
  const summary = [
    matched.length && `matched ${matched.length} payment${matched.length === 1 ? "" : "s"}`,
    cancelled.length && `set aside ${cancelled.length} duplicate invoice${cancelled.length === 1 ? "" : "s"}`,
  ].filter(Boolean).join(" and ");
  return (
    <li className="border-b border-border/70">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-3.5 hover:bg-raised/50">
          <span className="grid size-[34px] shrink-0 place-items-center rounded-full bg-mint-soft text-mint">
            <Sparkles className="size-4" />
          </span>
          <span className="flex-1 text-sm text-muted-foreground">
            <span className="text-foreground">Rumli</span> {summary}
          </span>
          <span className="text-xs text-muted-foreground group-open:hidden">Show</span>
          <span className="hidden text-xs text-muted-foreground group-open:inline">Hide</span>
        </summary>
        <ul className="pb-2">
          {events.map((e, i) => {
            if (e.kind === "matched") {
              return (
                <li key={i}>
                  <Link
                    href={href(nav, { tenant: e.tenantId, payment: undefined, invoice: undefined })}
                    className={cn("flex items-center gap-3 py-1.5 pr-5 pl-[4.25rem] text-xs hover:bg-raised/50", e.tenantId === nav.tenant && "bg-raised")}
                  >
                    <TenantAvatar id={e.tenantId} name={name(e.tenantId)} size={20} />
                    <span className="flex-1 truncate">{name(e.tenantId)}</span>
                    <span className="text-muted-foreground">{METHOD[e.method]}</span>
                    <span className="w-16 text-right tabular-nums">{kr(e.payment.amount)}</span>
                  </Link>
                </li>
              );
            }
            if (e.kind === "cancelled") {
              return (
                <li key={i}>
                  <Link
                    href={href(nav, { tenant: e.tenantId, payment: undefined, invoice: undefined })}
                    className="flex items-center gap-3 py-1.5 pr-5 pl-[4.25rem] text-xs hover:bg-raised/50"
                  >
                    <CopyX className="size-4 text-muted-foreground" />
                    <span className="flex-1 truncate">{name(e.tenantId)}</span>
                    <span className="text-muted-foreground">{e.invoiceId} copies {e.original}</span>
                  </Link>
                </li>
              );
            }
            return null;
          })}
        </ul>
      </details>
    </li>
  );
}

function dayLabel(date: string, asOf: string) {
  const d = daysBetween(date, asOf);
  return d === 0 ? "Today" : d === 1 ? "Yesterday" : new Date(date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });
}

/** The line that says what the message was about, not the greeting. */
function snippet(note: string) {
  const lines = note.split("\n").map((l) => l.trim()).filter(Boolean);
  return (lines.find((l, i) => i > 0 && !/^(hi|hej|dear)\b/i.test(l)) ?? lines[0] ?? "").slice(0, 140);
}

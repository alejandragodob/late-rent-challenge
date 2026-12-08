import Link from "next/link";
import { cn } from "@/lib/utils";
import { TenantAvatar, UnknownSender } from "./tenant-avatar";
import { FILTERS, href, type Filter, type Nav } from "./nav";

export type ListItem = {
  key: string;
  select: Pick<Nav, "tenant" | "payment" | "invoice">;
  title: string;
  amount: string;
  lines: string[];
  /** The tenant the row is about, or null for a transfer whose sender we can't tell. */
  who: { id: string; name: string } | null;
  tone: "late" | "warn" | "hold" | "ok";
};

export type Group = { id: string; filter?: Exclude<Filter, "all">; title: string; hint?: string; items: ListItem[] };

const DOT = { late: "bg-coral", warn: "bg-sand", hold: "bg-muted-foreground", ok: "bg-mint" };

/**
 * A list of tenants in groups. Needs attention: grouped by what they need, with chips to
 * narrow it to one kind of work. My tenants: everyone you look after, by how they stand.
 */
export function ReviewList(props: {
  nav: Nav;
  groups: Group[];
  title: string;
  subtitle: string;
  /** Filter chips with counts, for the Needs attention list. */
  counts?: Record<Filter, number>;
}) {
  const { nav, groups, title, subtitle, counts } = props;
  const shown = nav.filter === "all" ? groups : groups.filter((g) => g.filter === nav.filter);
  const isSelected = (i: ListItem) =>
    (i.select.tenant && i.select.tenant === nav.tenant) ||
    (i.select.payment && i.select.payment === nav.payment) ||
    (i.select.invoice && i.select.invoice === nav.invoice);
  const chips: { id: Filter; label: string }[] = [{ id: "all", label: "All" }, ...FILTERS];

  return (
    <div className="mb-3 flex w-[26rem] shrink-0 flex-col overflow-hidden rounded-2xl border border-border bg-background">
      <div className="border-b border-border px-5 pt-5 pb-4">
        <h1 className="text-lg">{title}</h1>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
        {counts && (
        <div className="mt-3 flex gap-1">
          {chips.map((c) => {
            const active = nav.filter === c.id;
            const n = counts[c.id];
            return (
              <Link
                key={c.id}
                href={href(nav, { filter: c.id, tenant: undefined, payment: undefined, invoice: undefined })}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-xs whitespace-nowrap transition-colors",
                  active
                    ? "border-foreground/80 bg-foreground text-background"
                    : "border-border text-muted-foreground hover:text-foreground",
                  !active && n === 0 && "opacity-50",
                )}
              >
                {c.label} <span className="tabular-nums opacity-70">{n}</span>
              </Link>
            );
          })}
        </div>
        )}
      </div>
      <ul className="flex-1 overflow-y-auto">
        {shown.every((g) => g.items.length === 0) && (
          <li className="px-5 py-10 text-center text-sm text-muted-foreground">Nobody here. Nice.</li>
        )}
        {shown
          .filter((g) => g.items.length > 0)
          .map((g) => (
            <li key={g.id}>
              <div className="sticky top-0 z-[1] flex items-baseline justify-between border-b border-border/70 bg-background/95 px-5 pt-4 pb-2 backdrop-blur">
                <span className="eyebrow">{g.title}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{g.items.length}</span>
              </div>
              <ul>
                {g.items.map((i) => (
                  <Row key={i.key} item={i} nav={nav} selected={!!isSelected(i)} />
                ))}
              </ul>
            </li>
          ))}
      </ul>
    </div>
  );
}

function Row({ item: i, nav, selected }: { item: ListItem; nav: Nav; selected: boolean }) {
  return (
    <li>
      <Link
        href={href(nav, { tenant: undefined, payment: undefined, invoice: undefined, ...i.select })}
        className={cn(
          "flex gap-3 border-b border-border/70 px-5 py-3.5 transition-colors",
          selected ? "bg-raised" : "hover:bg-raised/50",
        )}
      >
        {i.who ? (
          <TenantAvatar id={i.who.id} name={i.who.name} size={34}>
            <span className={cn("absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-background", DOT[i.tone])} />
          </TenantAvatar>
        ) : (
          <UnknownSender size={34} />
        )}
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm">{i.title}</span>
            </span>
            <span className="shrink-0 text-sm tabular-nums">{i.amount}</span>
          </span>
          {i.lines.map((l) => (
            <span key={l} className="block truncate text-xs text-muted-foreground">
              {l}
            </span>
          ))}
        </span>
      </Link>
    </li>
  );
}

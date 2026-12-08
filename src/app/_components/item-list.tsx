import Link from "next/link";
import { cn } from "@/lib/utils";
import { href, SECTIONS, type Nav } from "./nav";

export type ListItem = {
  key: string;
  select: Pick<Nav, "tenant" | "payment" | "invoice">;
  title: string;
  amount: string;
  lines: string[];
  tone: "late" | "warn" | "hold";
};

const DOT = { late: "bg-coral", warn: "bg-sand", hold: "bg-muted-foreground" };

export function ItemList({ nav, items }: { nav: Nav; items: ListItem[] }) {
  const section = SECTIONS.find((s) => s.id === nav.section)!;
  const isSelected = (i: ListItem) =>
    (i.select.tenant && i.select.tenant === nav.tenant) ||
    (i.select.payment && i.select.payment === nav.payment) ||
    (i.select.invoice && i.select.invoice === nav.invoice);

  return (
    <div className="my-3 flex w-[22rem] shrink-0 flex-col overflow-hidden rounded-2xl border border-border bg-background">
      <div className="border-b border-border px-5 pt-5 pb-4">
        <h1 className="text-lg">{section.label}</h1>
        <p className="text-xs text-muted-foreground">{section.hint}</p>
      </div>
      <ul className="flex-1 overflow-y-auto">
        {items.length === 0 && <li className="px-5 py-10 text-center text-sm text-muted-foreground">All clear.</li>}
        {items.map((i) => (
          <li key={i.key}>
            <Link
              href={href(nav, { tenant: undefined, payment: undefined, invoice: undefined, ...i.select })}
              className={cn(
                "flex gap-3 border-b border-border/70 px-5 py-3.5 transition-colors",
                isSelected(i) ? "bg-raised" : "hover:bg-raised/50",
              )}
            >
              <span className={cn("mt-[7px] size-2 shrink-0 rounded-full", DOT[i.tone])} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm">{i.title}</span>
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
        ))}
      </ul>
    </div>
  );
}

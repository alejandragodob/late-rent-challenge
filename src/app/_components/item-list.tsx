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

const DOT = { late: "bg-red-500", warn: "bg-amber-500", hold: "bg-slate-400" };

export function ItemList({ nav, items }: { nav: Nav; items: ListItem[] }) {
  const section = SECTIONS.find((s) => s.id === nav.section)!;
  const isSelected = (i: ListItem) =>
    (i.select.tenant && i.select.tenant === nav.tenant) ||
    (i.select.payment && i.select.payment === nav.payment) ||
    (i.select.invoice && i.select.invoice === nav.invoice);

  return (
    <div className="flex w-[22rem] shrink-0 flex-col border-r border-border bg-background">
      <div className="border-b border-border px-4 py-4">
        <h1 className="text-base font-semibold tracking-tight">{section.label}</h1>
        <p className="text-xs text-muted-foreground">{section.hint}</p>
      </div>
      <ul className="flex-1 overflow-y-auto">
        {items.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted-foreground">All clear.</li>}
        {items.map((i) => (
          <li key={i.key}>
            <Link
              href={href(nav, { tenant: undefined, payment: undefined, invoice: undefined, ...i.select })}
              className={cn(
                "flex gap-3 border-b border-border px-4 py-3 transition-colors",
                isSelected(i) ? "bg-indigo-50/70" : "hover:bg-muted/50",
              )}
            >
              <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", DOT[i.tone])} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-medium">{i.title}</span>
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

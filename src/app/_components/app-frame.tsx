import { Banknote, Building2, FileText, LayoutGrid, MessageSquare, Users, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { TeamOnline } from "./presence";

/**
 * Where this lives in Rumli. Rumli runs the management itself ("we collect the rent,
 * reconcile payments and follow up on arrears"), so this is a tool for Rumli's own
 * property managers, inside Rent, next to invoicing and bank reconciliation.
 * Only Rent is built; the other areas are shown for context.
 */
const AREAS = [
  { label: "Overview", icon: LayoutGrid },
  { label: "Properties", icon: Building2 },
  { label: "Tenants", icon: Users },
  { label: "Rent", icon: Banknote, active: true },
  { label: "Maintenance", icon: Wrench },
  { label: "Documents", icon: FileText },
  { label: "Messages", icon: MessageSquare },
];

export function AppRail() {
  return (
    <nav aria-label="Rumli" className="flex w-[4.5rem] shrink-0 flex-col items-center border-r border-border/60 bg-canvas py-5">
      <div className="mb-6 font-serif text-xl leading-none">rumli.</div>
      <ul className="flex flex-col gap-1">
        {AREAS.map(({ label, icon: Icon, active }) => (
          <li key={label}>
            <span
              aria-current={active ? "page" : undefined}
              aria-disabled={!active}
              title={active ? undefined : `${label} (not part of this prototype)`}
              className={cn(
                "flex w-16 flex-col items-center gap-1 rounded-xl py-2 text-[10px]",
                active ? "bg-raised text-foreground" : "cursor-default text-muted-foreground/60",
              )}
            >
              <Icon className="size-[18px]" />
              {label}
            </span>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Breadcrumb and today's date, above both Rent screens. */
export function TopBar({ asOf, page, me }: { asOf: string; page: string; me: string }) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-6 pr-6">
      <div className="flex items-center gap-3 text-sm">
        <span className="text-muted-foreground">Rent</span>
        <span className="text-muted-foreground/50">/</span>
        <span>{page}</span>
      </div>
      <div className="flex items-center gap-4 text-sm text-muted-foreground">
        <TeamOnline />
        Today, {new Date(asOf).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
        <span className="flex items-center gap-2 text-foreground" title={`Signed in as ${me}`}>
          <Avatar name={me} size={28} />
          {me}
        </span>
      </div>
    </header>
  );
}

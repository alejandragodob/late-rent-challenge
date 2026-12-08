import Link from "next/link";
import { ArrowLeftRight, BellDot, FileText, LayoutDashboard, Users } from "lucide-react";
import { cn, fmtDate } from "@/lib/utils";
import { href, type Nav } from "./nav";

/**
 * Rent's own menu: the Overview, everyone you look after, and a shortcut straight to
 * the ones who need something. Invoices and Bank reconciliation exist in Rumli, not here.
 */
export function Sidebar(props: { nav: Nav; tenants: number; attention: number; asOf: string }) {
  const { nav, tenants, attention, asOf } = props;
  const reset = { filter: "all" as const, tenant: undefined, payment: undefined, invoice: undefined };
  const item = (active: boolean) =>
    cn(
      "flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm transition-colors",
      active ? "bg-raised text-foreground" : "text-muted-foreground hover:bg-raised/60 hover:text-foreground",
    );

  return (
    <aside className="flex w-56 shrink-0 flex-col bg-canvas">
      <div className="px-5 pt-[1.1rem] pb-5">
        <div className="text-lg leading-tight">Rent</div>
        <div className="mt-0.5 text-xs text-muted-foreground">Collection and arrears</div>
      </div>

      <nav className="flex flex-col gap-0.5 px-3">
        <Link
          href={href(nav, { view: "overview", ...reset })}
          aria-current={nav.view === "overview" ? "page" : undefined}
          className={item(nav.view === "overview")}
        >
          <LayoutDashboard className="size-4" />
          Overview
        </Link>
        <Link
          href={href(nav, { view: "tenants", ...reset })}
          aria-current={nav.view === "tenants" ? "page" : undefined}
          className={item(nav.view === "tenants")}
        >
          <Users className="size-4" />
          <span className="flex-1">My tenants</span>
          <span className="px-2 text-xs text-muted-foreground tabular-nums">{tenants}</span>
        </Link>
        <Link
          href={href(nav, { view: "review", ...reset })}
          aria-current={nav.view === "review" ? "page" : undefined}
          className={item(nav.view === "review")}
        >
          <BellDot className="size-4" />
          <span className="flex-1">Needs attention</span>
          {attention > 0 && (
            <span className="rounded-full bg-sand-soft px-2 text-xs text-sand tabular-nums">{attention}</span>
          )}
        </Link>

        <div className="my-3 border-t border-border/60" />
        {[
          { label: "Invoices", icon: FileText },
          { label: "Bank reconciliation", icon: ArrowLeftRight },
        ].map(({ label, icon: Icon }) => (
          <span
            key={label}
            aria-disabled
            title={`${label} (not part of this prototype)`}
            className="flex cursor-default items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm text-muted-foreground/50"
          >
            <Icon className="size-4" />
            {label}
          </span>
        ))}
      </nav>

      {/* Live status, like a real bank connection. */}
      <div className="mt-auto flex items-center gap-2 px-5 py-4 text-xs text-muted-foreground">
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-mint opacity-60" />
          <span className="relative inline-flex size-2 rounded-full bg-mint" />
        </span>
        Bank synced · {fmtDate(asOf, true)}
      </div>
    </aside>
  );
}

import Link from "next/link";
import type { ReactNode } from "react";
import { Banknote, Building2, ChevronRight, FileText, LayoutGrid, MessageSquare, Users, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";
import { TEAM } from "@/server/state";
import { PresenceBeacon, TeamBar } from "./presence";
import { url, LATE, RENT, type Ctx } from "./ctx";

/**
 * Rumli's platform frame: the side menu with every area, a top bar with the breadcrumb and
 * who else is here. Only Overview and Rent are built in this prototype.
 */
const MENU = [
  { id: "overview", label: "Overview", icon: LayoutGrid, path: "/" },
  { id: "properties", label: "Properties", icon: Building2 },
  { id: "tenants", label: "Tenants", icon: Users },
  { id: "rent", label: "Rent", icon: Banknote, path: RENT },
  { id: "maintenance", label: "Maintenance", icon: Wrench },
  { id: "documents", label: "Documents", icon: FileText },
  { id: "messages", label: "Messages", icon: MessageSquare },
] as const;

export type Crumb = { label: string; href?: string };

export function Shell(props: {
  ctx: Ctx;
  active: "overview" | "rent";
  crumbs: Crumb[];
  /** The page, for "Jonas is on this page". */
  page: string;
  tenant?: { id: string; name: string } | null;
  children: ReactNode;
}) {
  const { ctx, active, crumbs, page, tenant, children } = props;
  return (
    <div className="flex min-h-screen flex-col min-[720px]:flex-row">
      <PresenceBeacon me={ctx.me} page={page} tenantId={tenant?.id ?? null} tenantName={tenant?.name ?? null} />
      <nav
        aria-label="Rumli"
        className="sticky top-0 z-20 flex shrink-0 items-center gap-1 overflow-x-auto border-b border-nav-line bg-nav px-3 py-2 min-[720px]:h-screen min-[720px]:w-[132px] min-[720px]:flex-col min-[720px]:items-stretch min-[720px]:overflow-visible min-[720px]:border-r min-[720px]:border-b-0 min-[720px]:px-3 min-[720px]:py-6"
      >
        <Link href={url(ctx, "/")} className="mr-2 shrink-0 text-center font-logo text-[26px] font-semibold tracking-tight text-ink min-[720px]:mr-0 min-[720px]:mb-6 min-[720px]:text-[30px]">
          rumli.
        </Link>
        <ul className="flex gap-1 min-[720px]:flex-col">
          {MENU.map((m) => {
            const Icon = m.icon;
            const on = active === m.id;
            const inner = (
              <>
                <Icon className="size-6 min-[720px]:size-7" strokeWidth={on ? 2.2 : 1.6} aria-hidden />
                <span>{m.label}</span>
              </>
            );
            const cls = cn(
              "flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2 text-[14px] min-[720px]:flex-col min-[720px]:gap-1 min-[720px]:py-3",
              on ? "bg-nav-active text-ink" : "text-nav-text",
            );
            return (
              <li key={m.id}>
                {"path" in m ? (
                  <Link href={url(ctx, m.path)} aria-current={on ? "page" : undefined} className={cn(cls, !on && "hover:bg-nav-hover")}>
                    {inner}
                  </Link>
                ) : (
                  <span aria-disabled="true" title={`${m.label} (not part of this prototype)`} className={cn(cls, "opacity-60")}>
                    {inner}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2 sm:px-8">
          <nav aria-label="Breadcrumb">
            <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
              {crumbs.map((c, i) => {
                const last = i === crumbs.length - 1;
                return (
                  <li key={i} className="flex items-center gap-1.5">
                    {i > 0 && <ChevronRight className="size-3.5" aria-hidden />}
                    {last ? (
                      <span aria-current="page" className="font-semibold text-ink">{c.label}</span>
                    ) : (
                      <Link href={c.href!} className="hover:text-ink">{c.label}</Link>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
          <TeamBar me={ctx.me} team={TEAM} page={page} />
        </header>
        <main className="mx-auto flex w-full max-w-[1240px] flex-col gap-7 px-4 pt-9 pb-16 sm:px-8">{children}</main>
      </div>
    </div>
  );
}

/** H1 + sub-line, with an optional action on the right. */
export function PageHead({ title, sub, aside }: { title: ReactNode; sub?: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="display text-[36px] leading-tight sm:text-[40px]">{title}</h1>
        {sub && <p className="mt-1.5 max-w-2xl text-[15px] text-muted">{sub}</p>}
      </div>
      {aside}
    </div>
  );
}

/** A key figure: label, big number, a line under it. */
export function Tile(props: { label: string; value: ReactNode; sub?: ReactNode; tone?: "warn" | "danger"; children?: ReactNode }) {
  return (
    <div className="card flex flex-col gap-1 p-5">
      <div className="text-[13px] text-muted">{props.label}</div>
      <div className={cn("display text-[30px] leading-tight", props.tone === "warn" && "text-warn-ink", props.tone === "danger" && "text-danger")}>
        {props.value}
      </div>
      {props.sub && <div className="text-[13px] text-muted">{props.sub}</div>}
      {props.children}
    </div>
  );
}

/** Rent's own pages: Overview and Late rent. */
export function RentTabs({ ctx, on, late }: { ctx: Ctx; on: "overview" | "late"; late?: number }) {
  const tabs = [
    { id: "overview", label: "Overview", href: url(ctx, RENT) },
    { id: "late", label: late != null ? `Late rent · ${late}` : "Late rent", href: url(ctx, LATE) },
  ] as const;
  return (
    <nav aria-label="Rent" className="-mt-4 flex gap-1 border-b border-line">
      {tabs.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          aria-current={on === t.id ? "page" : undefined}
          className={cn(
            "-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-sm",
            on === t.id ? "border-ink font-semibold text-ink" : "border-transparent text-muted hover:text-ink",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

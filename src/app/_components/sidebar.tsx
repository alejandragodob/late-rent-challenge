import Link from "next/link";
import { CalendarDays, CheckCheck, Clock, Hourglass, Mail, PauseCircle, Repeat } from "lucide-react";
import { cn, fmtDate } from "@/lib/utils";
import { setUser } from "../actions";
import { href, ret, SECTIONS, type Nav, type Section } from "./nav";

const ICONS: Record<Section, typeof Mail> = {
  check: CheckCheck,
  remind: Mail,
  follow: Repeat,
  waiting: Hourglass,
  hold: PauseCircle,
};

export function Sidebar(props: {
  nav: Nav;
  counts: Record<Section, number>;
  user: string | null;
  asOf: string;
  team: string[];
}) {
  const { nav, counts, user, asOf, team } = props;
  const base = { tenant: undefined, payment: undefined, invoice: undefined };

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-border bg-background">
      <div className="px-4 pt-5 pb-4">
        <div className="text-[15px] font-semibold tracking-tight">Rent follow-up</div>
        <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
          <Clock className="size-3" /> Bank data up to {fmtDate(asOf, true)}
        </div>
      </div>

      {/* Who's working: decides "My day" and who a contact is logged as. */}
      <form action={setUser} className="mx-3 mb-3 flex rounded-lg bg-muted p-0.5 text-sm">
        <input type="hidden" name="ret" value={ret(nav)} />
        {team.map((t) => (
          <button
            key={t}
            name="user"
            value={t}
            className={cn(
              "flex-1 rounded-md px-2 py-1.5 font-medium transition-colors",
              user === t ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t}
          </button>
        ))}
      </form>

      {user && (
        <div className="mx-3 mb-4 grid grid-cols-2 gap-1 text-xs">
          {(["mine", "team"] as const).map((v) => (
            <Link
              key={v}
              href={href(nav, { ...base, view: v })}
              className={cn(
                "rounded-md px-2 py-1 text-center font-medium",
                nav.view === v ? "bg-indigo-50 text-indigo-700" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {v === "mine" ? "My day" : "Whole team"}
            </Link>
          ))}
        </div>
      )}

      <nav className="flex flex-col gap-0.5 px-2">
        {SECTIONS.map((s) => {
          const Icon = ICONS[s.id];
          const active = nav.section === s.id;
          return (
            <Link
              key={s.id}
              href={href(nav, { ...base, section: s.id })}
              className={cn(
                "group flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm",
                active ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
              )}
            >
              <Icon className="size-4" />
              <span className="flex-1">{s.label}</span>
              <span
                className={cn(
                  "rounded-full px-1.5 text-xs tabular-nums",
                  s.id === "check" && counts.check > 0 ? "bg-amber-100 text-amber-800" : "text-muted-foreground",
                )}
              >
                {counts[s.id]}
              </span>
            </Link>
          );
        })}
      </nav>

      <form method="get" className="mt-auto border-t border-border p-3 text-xs text-muted-foreground">
        <input type="hidden" name="view" value={nav.view} />
        <input type="hidden" name="section" value={nav.section} />
        <label className="mb-1 flex items-center gap-1" htmlFor="asOf">
          <CalendarDays className="size-3" /> Pretend today is
        </label>
        <div className="flex gap-1">
          <input
            id="asOf"
            name="asOf"
            type="date"
            defaultValue={asOf}
            className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1"
          />
          <button className="rounded-md border border-border px-2 hover:bg-muted">Go</button>
        </div>
      </form>
    </aside>
  );
}

import Link from "next/link";
import { CalendarDays, CheckCheck, Hourglass, Mail, PauseCircle, Repeat } from "lucide-react";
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
    <aside className="flex w-60 shrink-0 flex-col bg-canvas">
      <div className="px-5 pt-6 pb-5">
        <div className="font-serif text-2xl leading-none tracking-tight">rumli.</div>
        <div className="mt-3 text-sm">Rent follow-up</div>
        <div className="mt-0.5 text-xs text-muted-foreground">Bank data up to {fmtDate(asOf, true)}</div>
      </div>

      {/* Who's working: decides "My day" and who a contact is logged as. */}
      <div className="px-3">
        <div className="eyebrow mb-1.5 px-2">You are</div>
        <form action={setUser} className="flex rounded-full bg-muted p-1 text-sm">
          <input type="hidden" name="ret" value={ret(nav)} />
          {team.map((t) => (
            <button
              key={t}
              name="user"
              value={t}
              className={cn(
                "flex-1 rounded-full px-2 py-1.5 font-medium transition-colors",
                user === t ? "bg-background text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t}
            </button>
          ))}
        </form>

        {user && (
          <div className="mt-2 grid grid-cols-2 gap-1 text-xs">
            {(["mine", "team"] as const).map((v) => (
              <Link
                key={v}
                href={href(nav, { ...base, view: v })}
                className={cn(
                  "rounded-full px-2 py-1.5 text-center font-medium transition-colors",
                  nav.view === v ? "bg-mint-soft text-mint" : "text-muted-foreground hover:bg-raised hover:text-foreground",
                )}
              >
                {v === "mine" ? "My day" : "Whole team"}
              </Link>
            ))}
          </div>
        )}
      </div>

      <nav className="mt-6 flex flex-col gap-0.5 px-3">
        <div className="eyebrow mb-1.5 px-2">Queue</div>
        {SECTIONS.map((s) => {
          const Icon = ICONS[s.id];
          const active = nav.section === s.id;
          const empty = counts[s.id] === 0;
          return (
            <Link
              key={s.id}
              href={href(nav, { ...base, section: s.id })}
              className={cn(
                "flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm transition-colors",
                active ? "bg-raised text-foreground" : "text-muted-foreground hover:bg-raised/60 hover:text-foreground",
                empty && !active && "opacity-50",
              )}
            >
              <Icon className="size-4" />
              <span className="flex-1">{s.label}</span>
              <span
                className={cn(
                  "rounded-full px-2 text-xs tabular-nums",
                  s.id === "check" && counts.check > 0 ? "bg-sand-soft text-sand" : "text-muted-foreground",
                )}
              >
                {counts[s.id]}
              </span>
            </Link>
          );
        })}
      </nav>

      <form method="get" className="mt-auto p-3 text-xs text-muted-foreground">
        <input type="hidden" name="view" value={nav.view} />
        <input type="hidden" name="section" value={nav.section} />
        <label className="eyebrow mb-1.5 flex items-center gap-1.5 px-2" htmlFor="asOf">
          <CalendarDays className="size-3" /> Pretend today is
        </label>
        <div className="flex gap-1">
          <input
            id="asOf"
            name="asOf"
            type="date"
            defaultValue={asOf}
            className="min-w-0 flex-1 rounded-full border border-border bg-background px-3 py-1.5 text-foreground"
          />
          <button className="rounded-full border border-border px-3 text-foreground hover:bg-raised">Go</button>
        </div>
      </form>
    </aside>
  );
}

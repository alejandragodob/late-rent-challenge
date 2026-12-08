import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Rumli's card: dark surface, hairline border, rows split by dividers, an optional tinted footer strip. */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("overflow-hidden rounded-2xl border border-border bg-background", className)}>{children}</div>;
}

export function CardHeader({ title, icon, aside }: { title: ReactNode; icon?: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border px-6 py-4">
      <div className="flex items-center gap-2.5 [&_svg]:size-4 [&_svg]:text-muted-foreground">
        {icon}
        <span>{title}</span>
      </div>
      {aside}
    </div>
  );
}

const FOOTER = {
  plain: "bg-canvas/60 text-muted-foreground",
  warn: "bg-sand-soft/60 text-foreground/85",
  ok: "bg-mint-soft/50 text-foreground/85",
  info: "bg-sky-soft/50 text-foreground/85",
};

export function CardFooter({ tone = "plain", children }: { tone?: keyof typeof FOOTER; children: ReactNode }) {
  return (
    <div className={cn("flex items-center gap-2.5 border-t border-border px-6 py-3.5 text-sm", FOOTER[tone])}>{children}</div>
  );
}

import { cn } from "@/lib/utils";

/** Big light figure with a small muted currency, like Rumli's "86.834 DKK". */
export function Money({ amount, className }: { amount: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-baseline gap-1 tabular-nums", className)}>
      <span className="text-4xl font-light tracking-tight">{amount.toLocaleString("da-DK")}</span>
      <span className="text-lg font-light text-muted-foreground">DKK</span>
    </span>
  );
}

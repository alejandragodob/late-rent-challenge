import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

// Soft tinted pills, as on Rumli's status chips ("✓ Paid", "Pending", "Following up").
export const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3",
  {
    variants: {
      variant: {
        default: "border-transparent bg-muted text-muted-foreground",
        late: "border-transparent bg-coral-soft text-coral",
        warn: "border-transparent bg-sand-soft text-sand",
        ok: "border-transparent bg-mint-soft text-mint",
        info: "border-transparent bg-sky-soft text-sky",
        outline: "border-border text-muted-foreground",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export function Badge({ className, variant, ...props }: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

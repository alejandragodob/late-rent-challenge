import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Rumli buttons: pills, as on rumli.com; 44px tall (touch target), Lucide icons at 16px. */
export const buttonVariants = cva(
  "inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-5 text-sm font-medium transition-colors disabled:cursor-not-allowed [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-primary text-white hover:bg-primary/85",
        dark: "bg-ink text-white hover:bg-ink/85",
        secondary: "border border-line bg-surface text-ink hover:bg-ground",
        ghost: "text-muted hover:bg-ground hover:text-ink",
        link: "min-h-11 px-0 text-accent underline-offset-4 hover:underline",
        locked: "border border-dashed border-line bg-surface text-muted",
      },
      size: { default: "", sm: "px-4 text-[13px]" },
    },
    defaultVariants: { variant: "primary", size: "default" },
  },
);

export function Button({
  className,
  variant,
  size,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

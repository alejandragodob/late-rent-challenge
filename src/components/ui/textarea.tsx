import type { TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn("w-full rounded-[10px] border border-line bg-surface px-3 py-2.5 text-sm leading-relaxed text-ink placeholder:text-muted", className)}
      {...props}
    />
  );
}

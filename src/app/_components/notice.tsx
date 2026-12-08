import { CircleAlert, CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";

export function Notice({ text, tone }: { text: string; tone: "ok" | "bad" }) {
  const Icon = tone === "bad" ? CircleAlert : CircleCheck;
  return (
    <div className="sticky top-0 z-10 px-8 pt-4">
      <div
        role="status"
        className={cn(
          "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm shadow-sm",
          tone === "bad" ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800",
        )}
      >
        <Icon className="size-4 shrink-0" />
        {text}
      </div>
    </div>
  );
}

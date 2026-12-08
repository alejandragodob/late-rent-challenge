import { CircleAlert, CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";

export function Notice({ text, tone }: { text: string; tone: "ok" | "bad" }) {
  const Icon = tone === "bad" ? CircleAlert : CircleCheck;
  return (
    <div className="sticky top-0 z-10 px-8 pt-4">
      <div
        role="status"
        className={cn(
          "flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm shadow-lg shadow-black/20",
          tone === "bad" ? "bg-coral-soft text-coral" : "bg-mint-soft text-mint",
        )}
      >
        <Icon className="size-4 shrink-0" />
        {text}
      </div>
    </div>
  );
}

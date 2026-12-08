"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { PenLine } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import type { Presence } from "@/server/presence";

/**
 * Live presence: who else has Rent open, on which tenant, and whether they're writing.
 * One heartbeat every few seconds (a plain POST; no websocket for a team of two).
 * When a colleague records something, open screens refresh so Activity shows it at once.
 */
const BEAT_MS = 3_000;
const TYPING_MS = 4_000;

type State = { others: Presence[] };
let state: State = { others: [] };
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const usePresence = () => useSyncExternalStore(subscribe, () => state, () => state);

/** Sends the heartbeat. Rendered once per page, with what the person has open. */
export function PresenceBeacon(props: { me: string; tenantId: string | null; tenantName: string | null }) {
  const { me, tenantId, tenantName } = props;
  const router = useRouter();

  useEffect(() => {
    let typing = false;
    let typingTimer: ReturnType<typeof setTimeout> | undefined;
    let seen: number | null = null;
    let stopped = false;

    const send = async () => {
      try {
        const res = await fetch("/api/presence", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ who: me, tenantId, tenantName, typing }),
        });
        if (!res.ok || stopped) return;
        const { others, changed } = (await res.json()) as { others: Presence[]; changed: number };
        set({ others });
        // A colleague saved something: show it. Not while you're typing, so nothing jumps under you.
        if (seen !== null && changed > seen && !typing) router.refresh();
        if (seen === null || !typing) seen = changed;
      } catch {
        // Offline for a moment: presence just goes quiet.
      }
    };

    const onInput = (e: Event) => {
      if (!(e.target instanceof HTMLTextAreaElement)) return;
      const wasTyping = typing;
      typing = true;
      clearTimeout(typingTimer);
      typingTimer = setTimeout(() => {
        typing = false;
        void send();
      }, TYPING_MS);
      if (!wasTyping) void send();
    };

    void send();
    const timer = setInterval(send, BEAT_MS);
    document.addEventListener("input", onInput);
    return () => {
      stopped = true;
      clearInterval(timer);
      clearTimeout(typingTimer);
      document.removeEventListener("input", onInput);
    };
  }, [me, tenantId, tenantName, router]);

  return null;
}

const doing = (p: Presence) =>
  p.tenantName ? `${p.typing ? "writing to" : "on"} ${p.tenantName.split(" ")[0]}` : "online";

/** In the top bar: the colleagues who have Rent open right now. */
export function TeamOnline() {
  const { others } = usePresence();
  if (!others.length) return null;
  return (
    <span className="flex items-center gap-3">
      {others.map((p) => (
        <span key={p.who} className="flex items-center gap-2 text-xs" title={`${p.who} is ${doing(p)}`}>
          <span className="relative">
            <Avatar name={p.who} size={24} />
            <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-mint ring-2 ring-canvas" />
          </span>
          <span>
            <span className="text-foreground">{p.who}</span> · {doing(p)}
          </span>
        </span>
      ))}
    </span>
  );
}

/** On a tenant: a colleague has the same tenant open, or is writing to them right now. */
export function SameTenant({ tenantId, first }: { tenantId: string; first: string }) {
  const here = usePresence().others.filter((p) => p.tenantId === tenantId);
  if (!here.length) return null;
  const writing = here.find((p) => p.typing);
  const p = writing ?? here[0];
  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-2xl border border-sand/40 bg-sand-soft/50 px-4 py-3 text-sm"
    >
      <span className="relative">
        <Avatar name={p.who} size={28} />
        <span className="absolute -right-0.5 -bottom-0.5 size-2.5 animate-pulse rounded-full bg-mint ring-2 ring-background" />
      </span>
      {writing ? (
        <span className="flex-1">
          <span className="inline-flex items-center gap-1.5">
            {p.who} is writing to {first} now <PenLine className="size-3.5 animate-pulse" />
          </span>{" "}
          <span className="text-muted-foreground">Wait before you send, so {first} doesn't get two messages.</span>
        </span>
      ) : (
        <span className="flex-1">
          {p.who} has {first} open too.
        </span>
      )}
    </div>
  );
}

/** At the top of Activity: what colleagues are doing this minute. */
export function LiveNow() {
  const { others } = usePresence();
  const busy = others.filter((p) => p.tenantName);
  if (!busy.length) return null;
  return (
    <ul className="border-b border-border">
      {busy.map((p) => (
        <li key={p.who} className="flex items-center gap-3 px-5 py-3 text-sm">
          <span className="relative">
            <Avatar name={p.who} size={30} />
            <span className="absolute -right-0.5 -bottom-0.5 size-2.5 animate-pulse rounded-full bg-mint ring-2 ring-background" />
          </span>
          <span className="flex-1">
            {p.who} is {p.typing ? "writing to" : "looking at"} {p.tenantName}
          </span>
          <span className="text-xs text-mint">Now</span>
        </li>
      ))}
    </ul>
  );
}

"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import type { Presence } from "@/server/presence";

/**
 * Live presence, one heartbeat every 3 seconds (a plain POST; no websocket for a team
 * of two). It says which page you're on, which tenant you have open, and which tenant
 * you're drafting for: that last one is the lock. When anyone records something, open
 * screens refresh, except while you're typing.
 */
const BEAT_MS = 3_000;
const TYPING_MS = 4_000;

type State = { others: Presence[]; lockedBy: string | null };
let state: State = { others: [], lockedBy: null };
let drafting: { id: string; name: string } | null = null;
let kick: (() => void) | null = null;
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const usePresence = () => useSyncExternalStore(subscribe, () => state, () => state);

/** Sends the heartbeat. Rendered once per page. */
export function PresenceBeacon(props: { me: string; page: string; tenantId: string | null; tenantName: string | null }) {
  const { me, page, tenantId, tenantName } = props;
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
          body: JSON.stringify({ who: me, page, tenantId, tenantName, drafting: drafting?.id, draftingName: drafting?.name, typing }),
          keepalive: true,
        });
        if (!res.ok || stopped) return;
        const data = (await res.json()) as { others: Presence[]; lockedBy: string | null; changed: number };
        set({ others: data.others, lockedBy: data.lockedBy });
        if (seen !== null && data.changed > seen && !typing) router.refresh();
        if (seen === null || !typing) seen = data.changed;
      } catch {
        // Offline for a moment: presence just goes quiet.
      }
    };
    kick = () => void send();

    const onInput = (e: Event) => {
      if (!(e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement)) return;
      const was = typing;
      typing = true;
      clearTimeout(typingTimer);
      typingTimer = setTimeout(() => {
        typing = false;
        void send();
      }, TYPING_MS);
      if (!was) void send();
    };

    void send();
    const timer = setInterval(send, BEAT_MS);
    document.addEventListener("input", onInput);
    return () => {
      stopped = true;
      kick = null;
      clearInterval(timer);
      clearTimeout(typingTimer);
      document.removeEventListener("input", onInput);
    };
  }, [me, page, tenantId, tenantName, router]);

  return null;
}

/** The drafting panel holds the lock while it's open. Returns who holds it instead, if someone else does. */
export function useDraftLock(tenantId: string, tenantName: string): string | null {
  useEffect(() => {
    drafting = { id: tenantId, name: tenantName };
    set({ lockedBy: null });
    kick?.();
    return () => {
      drafting = null;
      kick?.();
    };
  }, [tenantId, tenantName]);
  return usePresence().lockedBy;
}

/** Top bar: "Jonas is on this page", and the team's avatars, green-ringed when online. */
export function TeamBar({ me, team, page }: { me: string; team: readonly string[]; page: string }) {
  const { others } = usePresence();
  const here = others.filter((p) => p.page === page);
  const online = new Set(others.map((p) => p.who));
  return (
    <div className="flex items-center gap-4">
      {here.length > 0 && (
        <span role="status" className="hidden items-center gap-2 text-[13px] text-muted sm:flex">
          <span className="size-2 rounded-full bg-ok-dot" aria-hidden />
          {here.map((p) => p.who).join(" and ")} {here.length === 1 ? "is" : "are"} on this page
        </span>
      )}
      <ul className="flex -space-x-2" aria-label="Team">
        {[me, ...team.filter((m) => m !== me)].map((m) => (
          <li key={m} title={m === me ? `${m} (you)` : online.has(m) ? `${m} · online` : `${m} · offline`}>
            <Avatar name={m} size={32} online={online.has(m)} className="border-2 border-surface" />
            <span className="sr-only">{m === me ? `${m} (you)` : `${m}, ${online.has(m) ? "online" : "offline"}`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Overview feed, live part: who is writing to whom this minute. */
export function LiveNow() {
  const busy = usePresence().others.filter((p) => p.drafting);
  if (!busy.length) return null;
  return (
    <>
      {busy.map((p) => (
        <li key={p.who} className="flex gap-3 border-b border-row px-5 py-3.5">
          <span className="relative">
            <Avatar name={p.who} size={32} />
            <span className="absolute -right-0.5 -bottom-0.5 size-2.5 animate-pulse rounded-full bg-ok-dot ring-2 ring-surface" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 text-sm">
            <span className="flex items-baseline justify-between gap-2">
              <span>
                <b className="font-medium">{p.who}</b> is writing to {p.draftingName}
              </span>
              <span className="text-xs font-medium text-ok-ink">Now</span>
            </span>
            <span className="mt-0.5 flex items-center gap-1 text-[13px] text-muted">
              <Lock className="size-3" aria-hidden /> {p.draftingName?.split(" ")[0]} is locked for everyone else
            </span>
          </span>
        </li>
      ))}
    </>
  );
}

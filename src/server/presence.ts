/**
 * Who has the app open right now, and on which tenant. Live, short-lived state: kept in
 * the server's memory, never in the database (it's not a decision, and it's stale after
 * seconds). One server process is enough for a team of two; several servers would share
 * this through Redis or a websocket service instead (DECISIONS.md, D12).
 */
export type Presence = {
  who: string;
  tenantId: string | null;
  tenantName: string | null;
  /** Typing in a message to this tenant. */
  typing: boolean;
  at: number;
};

/** Gone after this long without a heartbeat (a closed tab). */
export const PRESENCE_TTL_MS = 12_000;

type Store = { people: Map<string, Presence>; changed: number };
// On globalThis so the route handler and the server actions share one store in dev too.
const g = globalThis as unknown as { __rentPresence?: Store };
const store: Store = (g.__rentPresence ??= { people: new Map(), changed: Date.now() });

export function beat(p: Omit<Presence, "at">, now = Date.now()): Presence[] {
  store.people.set(p.who, { ...p, at: now });
  return others(p.who, now);
}

export function others(me: string, now = Date.now()): Presence[] {
  return [...store.people.values()].filter((p) => p.who !== me && now - p.at < PRESENCE_TTL_MS);
}

/** Someone recorded something: open screens refresh to show it. */
export function touch(now = Date.now()) {
  store.changed = now;
}
export const lastChange = () => store.changed;

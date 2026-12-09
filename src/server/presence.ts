import type { Lock } from "@/domain/chase";

/**
 * Who has Rent open right now, on which page, and who is writing to which tenant.
 * Live, short-lived state: kept in the server's memory, never in the database (it's not
 * a decision, and it's stale after seconds). One server process is enough for a team of
 * two; several servers would share this through Redis or a websocket service (D12).
 *
 * A **lock** is an open draft: the first person to open a draft for a tenant holds it
 * until they send, close it, close the tab, or leave it idle for 10 minutes.
 */
export type Presence = {
  who: string;
  /** The page they're on (path only). */
  page: string | null;
  /** Tenant open on screen, if any. */
  tenantId: string | null;
  tenantName: string | null;
  /** Tenant they have a draft open for. */
  drafting: string | null;
  draftingName: string | null;
  typing: boolean;
  at: number;
  draftSince: number;
  activeAt: number;
};

/** Gone after this long without a heartbeat (a closed tab). */
export const PRESENCE_TTL_MS = 12_000;
/** A draft nobody has touched for this long stops blocking others. */
export const LOCK_IDLE_MS = 10 * 60_000;

type Store = { people: Map<string, Presence>; changed: number };
// On globalThis so the route handler, the pages and the server actions share one store in dev too.
const g = globalThis as unknown as { __rentPresence2?: Store };
const store: Store = (g.__rentPresence2 ??= { people: new Map(), changed: Date.now() });

const fresh = (p: Presence, now: number) => now - p.at < PRESENCE_TTL_MS;

export function beat(
  p: Pick<Presence, "who" | "page" | "tenantId" | "tenantName" | "drafting" | "draftingName" | "typing">,
  now = Date.now(),
): { others: Presence[]; lockedBy: string | null } {
  const prev = store.people.get(p.who);
  const draftChanged = (prev?.drafting ?? null) !== p.drafting;
  const next: Presence = {
    ...p,
    at: now,
    draftSince: draftChanged || !prev ? now : prev.draftSince,
    activeAt: p.typing || draftChanged || !prev ? now : prev.activeAt,
  };
  store.people.set(p.who, next);
  if (draftChanged) touch(now); // a lock was taken or released: lists elsewhere update
  const holder = p.drafting ? locks(now).get(p.drafting) : undefined;
  return { others: others(p.who, now), lockedBy: holder && holder.by !== p.who ? holder.by : null };
}

export function others(me: string, now = Date.now()): Presence[] {
  return [...store.people.values()].filter((p) => p.who !== me && fresh(p, now));
}

/** Tenant id -> who holds the draft. The earliest opener wins. */
export function locks(now = Date.now()): Map<string, Lock> {
  const held = new Map<string, Lock>();
  const drafting = [...store.people.values()]
    .filter((p) => p.drafting && fresh(p, now) && now - p.activeAt < LOCK_IDLE_MS)
    .sort((a, b) => a.draftSince - b.draftSince);
  for (const p of drafting) if (!held.has(p.drafting!)) held.set(p.drafting!, { by: p.who, since: p.draftSince });
  return held;
}

/** Sent or cancelled: the draft lock goes at once, without waiting for the next heartbeat. */
export function release(who: string, now = Date.now()) {
  const p = store.people.get(who);
  if (p?.drafting) store.people.set(who, { ...p, drafting: null, draftingName: null, draftSince: now });
  touch(now);
}

/** Someone recorded something: open screens refresh to show it. */
export function touch(now = Date.now()) {
  store.changed = now;
}
export const lastChange = () => store.changed;

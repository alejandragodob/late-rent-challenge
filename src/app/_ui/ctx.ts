import { DEFAULT_ME, resolveAsOf, resolveMe, TEAM, type Member } from "@/server/state";

/** Who is looking, and at which "today". Read from the URL on every page. */
export type Ctx = { me: Member; colleague: Member; asOf: string; params: { as?: string; asOf?: string } };

export function ctxFrom(q: Record<string, string | undefined>): Ctx {
  const me = resolveMe(q.as);
  return {
    me,
    colleague: TEAM.find((m) => m !== me)!,
    asOf: resolveAsOf(q.asOf),
    params: { as: me !== DEFAULT_ME ? me : undefined, asOf: q.asOf || undefined },
  };
}

/** A link that keeps who you are (`as`) and the date (`asOf`). Empty values are dropped. */
export function url(ctx: Ctx, path: string, params: Record<string, string | number | undefined | null> = {}): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, ...ctx.params })) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const q = p.toString();
  return q ? `${path}?${q}` : path;
}

export const RENT = "/rent";
export const LATE = "/rent/late";
export const tenantHref = (ctx: Ctx, id: string, params: Record<string, string | undefined> = {}) => url(ctx, `${LATE}/${id}`, params);

/** "13 Oct" / "13 Oct 2026" */
export const day = (d: string, year = false) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
export const monthName = (period: string, style: "long" | "short" = "long") =>
  new Date(`${period}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: style, timeZone: "UTC" });
/** "13.900" — Danish thousands separator. The currency is shown next to it. */
export const num = (n: number) => n.toLocaleString("da-DK");
export const dkk = (n: number) => `${num(n)} DKK`;
/** A demo address: the challenge data has no e-mails. example.com is reserved, so nothing reaches anyone. */
export function tenantEmail(name: string): string {
  const ascii = name.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "o").replace(/å/g, "aa").normalize("NFD").replace(/[̀-ͯ]/g, "");
  return `${ascii.split(/\s+/).join(".")}@example.com`;
}

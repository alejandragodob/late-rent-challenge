/** Rent's screens: the dashboard, who did what, and your tenants who need something. */
export type View = "overview" | "activity" | "review";

/** What a tenant in Needs attention needs. "all" shows every group, in this order. */
export type Filter = "all" | "check" | "remind" | "follow" | "waiting";

export const FILTERS: { id: Exclude<Filter, "all">; label: string; group: string; hint: string }[] = [
  { id: "check", label: "Check", group: "Check before writing", hint: "A payment came in that might be theirs" },
  { id: "remind", label: "Remind", group: "Send a first reminder", hint: "Late, and nobody has written yet" },
  { id: "follow", label: "Follow up", group: "Follow up", hint: "Written a week ago, still not paid" },
  { id: "waiting", label: "Waiting", group: "Waiting for them", hint: "Contacted recently. Comes back by itself" },
];

export type Nav = {
  view: View;
  filter: Filter;
  tenant?: string;
  payment?: string;
  invoice?: string;
  asOf?: string;
  /** Signed in as someone other than the default (the demo's second person). */
  as?: string;
};

/** Build a URL for a screen. Every screen is a link: shareable, back-button friendly, no client state. */
export function href(nav: Nav, patch: Partial<Nav> = {}): string {
  const next = { ...nav, ...patch };
  const p = new URLSearchParams();
  if (next.view !== "overview") {
    p.set("view", next.view);
    if (next.view === "review" && next.filter !== "all") p.set("f", next.filter);
    if (next.tenant) p.set("t", next.tenant);
    if (next.payment) p.set("p", next.payment);
    if (next.invoice) p.set("i", next.invoice);
  }
  if (next.asOf) p.set("asOf", next.asOf);
  if (next.as) p.set("as", next.as);
  const q = p.toString();
  return q ? `/?${q}` : "/";
}

/** Open one tenant (or payment, or invoice) in Needs attention, from anywhere. */
export const open = (nav: Nav, select: Pick<Nav, "tenant" | "payment" | "invoice">) =>
  href(nav, { view: "review", filter: "all", tenant: undefined, payment: undefined, invoice: undefined, ...select });

/** The query string to come back to after an action. */
export const ret = (nav: Nav) => href(nav).replace(/^\/\??/, "");

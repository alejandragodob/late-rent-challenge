export type View = "mine" | "team";
export type Section = "check" | "remind" | "follow" | "waiting" | "hold";

export const SECTIONS: { id: Section; label: string; hint: string }[] = [
  { id: "check", label: "Check first", hint: "Money we couldn't place, and billing errors" },
  { id: "remind", label: "First reminder", hint: "Late, nobody has written yet" },
  { id: "follow", label: "Follow up", hint: "Written a week ago, still not paid" },
  { id: "waiting", label: "Waiting", hint: "Contacted recently. Comes back by itself" },
  { id: "hold", label: "On hold", hint: "Late, but a payment might be theirs" },
];

export type Nav = {
  view: View;
  section: Section;
  tenant?: string;
  payment?: string;
  invoice?: string;
  asOf?: string;
};

/** Build a URL for a screen. Every screen is a link: shareable, back-button friendly, no client state. */
export function href(nav: Nav, patch: Partial<Nav> = {}): string {
  const next = { ...nav, ...patch };
  const p = new URLSearchParams();
  p.set("view", next.view);
  p.set("section", next.section);
  if (next.tenant) p.set("t", next.tenant);
  if (next.payment) p.set("p", next.payment);
  if (next.invoice) p.set("i", next.invoice);
  if (next.asOf) p.set("asOf", next.asOf);
  return `/?${p}`;
}

/** The query string to come back to after an action. */
export const ret = (nav: Nav) => href(nav).slice(2);

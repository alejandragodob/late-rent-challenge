/**
 * Comments, the way Figma does them: pinned to one thing (an invoice, a payment, an email,
 * or the tenant as a whole), threaded, and resolved when they're done. A comment on
 * "INV-0862" says what it's about without having to say it in words; a loose note
 * ("pays Friday") on a tenant page didn't say what it referred to, who it was for, or
 * whether it still applied.
 */

/** What a comment is pinned to. "tenant" is the tenant as a whole. */
export type Anchor = "tenant" | `invoice:${string}` | `payment:${string}` | `email:${number}`;

export type Comment = {
  id: number;
  tenantId: string;
  by: string;
  text: string;
  createdAt: string;
  anchor: string | null;
  parentId: number | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
};

export type Thread = {
  root: Comment;
  replies: Comment[];
  anchor: Anchor;
  resolved: boolean;
  /** Everyone in the thread, in order of first comment. */
  people: string[];
  /** The newest comment's time. */
  lastAt: string;
};

export const anchorOf = (c: Pick<Comment, "anchor">): Anchor => (isAnchor(c.anchor) ? c.anchor : "tenant");

export function isAnchor(a: string | null | undefined): a is Anchor {
  return a === "tenant" || /^(invoice|payment):.+$/.test(a ?? "") || /^email:\d+$/.test(a ?? "");
}

/** Group comments into threads, oldest reply first; threads newest-active first. */
export function buildThreads(comments: Comment[], tenantId?: string): Thread[] {
  const mine = tenantId ? comments.filter((c) => c.tenantId === tenantId) : comments;
  const byParent = new Map<number, Comment[]>();
  for (const c of mine) if (c.parentId != null) byParent.set(c.parentId, [...(byParent.get(c.parentId) ?? []), c]);
  return mine
    .filter((c) => c.parentId == null)
    .map((root) => {
      const replies = (byParent.get(root.id) ?? []).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const all = [root, ...replies];
      return {
        root,
        replies,
        anchor: anchorOf(root),
        resolved: root.resolvedAt != null,
        people: [...new Set(all.map((c) => c.by))],
        lastAt: all.at(-1)!.createdAt,
      };
    })
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/** Open threads per tenant (for the count on the late list) and per anchor (for the pins). */
export function openCounts(threads: Thread[]): { byTenant: Map<string, number>; byAnchor: Map<string, number> } {
  const byTenant = new Map<string, number>();
  const byAnchor = new Map<string, number>();
  for (const t of threads) {
    if (t.resolved) continue;
    byTenant.set(t.root.tenantId, (byTenant.get(t.root.tenantId) ?? 0) + 1);
    const k = `${t.root.tenantId}|${t.anchor}`;
    byAnchor.set(k, (byAnchor.get(k) ?? 0) + 1);
  }
  return { byTenant, byAnchor };
}

/** Threads someone hasn't answered: the last word is a colleague's, and it's still open. */
export function waitingOn(threads: Thread[], me: string): Thread[] {
  return threads.filter((t) => !t.resolved && (t.replies.at(-1) ?? t.root).by !== me);
}

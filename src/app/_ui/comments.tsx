import Link from "next/link";
import { Check, MessageCircle, MessageCirclePlus, RotateCcw, X } from "lucide-react";
import type { Anchor, Thread } from "@/domain/comments";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { addComment, deleteComment, resolveThread } from "../actions";
import { Ret } from "./chase";
import { url, type Ctx } from "./ctx";

/**
 * Figma-style comments on the tenant page. Every invoice, payment and email has a pin on
 * its row; clicking it opens the thread right there, under the thing it's about. The open
 * thread is in the URL (`?c=invoice:INV-0862`), so it survives a reload and can be linked.
 */

export type CommentCtx = { ctx: Ctx; path: string; tenantId: string; open: string | null; threads: Thread[] };

const when = (at: string) => {
  const min = Math.round((Date.now() - Date.parse(at)) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.round(min / 60)} h ago`;
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

const hrefFor = (c: CommentCtx, anchor: Anchor | null) => `${url(c.ctx, c.path, { c: anchor ?? undefined })}${anchor ? `#c-${anchor}` : ""}`;

/** The pin on a row: faces of who commented and how many open threads, or a quiet "add" icon. */
export function CommentPin({ c, anchor, what }: { c: CommentCtx; anchor: Anchor; what: string }) {
  const threads = c.threads.filter((t) => t.anchor === anchor && !t.resolved);
  const open = c.open === anchor;
  const people = [...new Set(threads.flatMap((t) => t.people))];
  return (
    <Link
      href={open ? hrefFor(c, null) : hrefFor(c, anchor)}
      scroll={false}
      aria-expanded={open}
      aria-label={threads.length ? `${threads.length} open ${threads.length === 1 ? "comment" : "comments"} on ${what}` : `Comment on ${what}`}
      title={threads.length ? undefined : `Comment on ${what}`}
      className={cn(
        "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full px-1.5 text-muted transition-colors",
        threads.length ? "text-ink" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-60",
        open ? "bg-ai text-ai-ink opacity-100" : "hover:bg-ground",
      )}
    >
      {threads.length ? (
        <>
          <span className="flex -space-x-1.5">
            {people.slice(0, 2).map((p) => (
              <Avatar key={p} name={p} size={22} className="ring-2 ring-surface" />
            ))}
          </span>
          <span className="text-[13px] font-semibold tabular-nums">{threads.length}</span>
        </>
      ) : (
        <MessageCirclePlus className="size-[18px]" aria-hidden />
      )}
    </Link>
  );
}

/** The open thread(s) for one pin, shown under the row it belongs to. */
export function ThreadBox({ c, anchor, what, here }: { c: CommentCtx; anchor: Anchor; what: string; here: string }) {
  const threads = c.threads.filter((t) => t.anchor === anchor);
  const open = threads.filter((t) => !t.resolved);
  const resolved = threads.filter((t) => t.resolved);
  const who = (by: string) => (by === c.ctx.me ? "You" : by);
  return (
    <div id={`c-${anchor}`} className="scroll-mt-24 rounded-[12px] border border-line bg-surface p-4 shadow-[0_6px_24px_rgba(33,44,41,0.10)]">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[13px] font-medium text-muted">
          <MessageCircle className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />
          On {what}
        </div>
        <Link href={hrefFor(c, null)} scroll={false} aria-label="Close comments" className="grid size-9 place-items-center rounded-full text-muted hover:bg-ground hover:text-ink">
          <X className="size-4" aria-hidden />
        </Link>
      </div>

      {open.map((t) => (
        <div key={t.root.id} className="mt-3 border-t border-row pt-3">
          <ol className="space-y-3">
            {[t.root, ...t.replies].map((m) => (
              <li key={m.id} className="flex gap-2.5">
                <Avatar name={m.by} size={28} />
                <div className="min-w-0 flex-1 text-sm">
                  <div className="flex items-baseline gap-2">
                    <b className="font-semibold">{who(m.by)}</b>
                    <span className="text-xs text-muted">{when(m.createdAt)}</span>
                    {m.by === c.ctx.me && (
                      <form action={deleteComment} className="ml-auto">
                        <Ret here={here} />
                        <input type="hidden" name="id" value={m.id} />
                        <button className="text-xs text-muted hover:text-ink">Delete</button>
                      </form>
                    )}
                  </div>
                  <p className="whitespace-pre-line">{m.text}</p>
                </div>
              </li>
            ))}
          </ol>
          <form action={addComment} className="mt-3 flex items-end gap-2">
            <Ret here={here} />
            <input type="hidden" name="tenantId" value={c.tenantId} />
            <input type="hidden" name="anchor" value={anchor} />
            <input type="hidden" name="parentId" value={t.root.id} />
            <label className="sr-only" htmlFor={`reply-${t.root.id}`}>Reply</label>
            <Textarea id={`reply-${t.root.id}`} name="text" rows={1} placeholder="Reply" className="min-h-11 flex-1" />
            <Button variant="secondary" size="sm">Reply</Button>
          </form>
          <form action={resolveThread} className="mt-1">
            <Ret here={here} />
            <input type="hidden" name="id" value={t.root.id} />
            <button className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-medium text-accent hover:underline">
              <Check className="size-4" aria-hidden /> Resolve
            </button>
          </form>
        </div>
      ))}

      <form action={addComment} className={cn("flex items-end gap-2", open.length ? "mt-2 border-t border-row pt-3" : "mt-3")}>
        <Ret here={here} />
        <input type="hidden" name="tenantId" value={c.tenantId} />
        <input type="hidden" name="anchor" value={anchor} />
        <Avatar name={c.ctx.me} size={28} className="mb-2" />
        <label className="sr-only" htmlFor={`new-${anchor}`}>New comment</label>
        <Textarea
          id={`new-${anchor}`}
          name="text"
          rows={2}
          autoFocus={!open.length}
          placeholder={open.length ? "Start a new thread" : `Comment on ${what}. ${c.ctx.colleague} will see it here and on the tenant.`}
          className="flex-1"
        />
        <Button variant="dark" size="sm">Comment</Button>
      </form>

      {resolved.length > 0 && (
        <details className="mt-2">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-[13px] text-muted hover:text-ink">
            {resolved.length} resolved
          </summary>
          <ul className="space-y-2">
            {resolved.map((t) => (
              <li key={t.root.id} className="flex items-start gap-2 rounded-[10px] bg-ground p-2.5 text-[13px] text-muted">
                <span className="min-w-0 flex-1">
                  <b className="font-medium text-ink">{who(t.root.by)}:</b> {t.root.text}
                  {t.replies.length ? ` (+${t.replies.length})` : ""} · resolved by {who(t.root.resolvedBy ?? "")}
                </span>
                <form action={resolveThread}>
                  <Ret here={here} />
                  <input type="hidden" name="id" value={t.root.id} />
                  <input type="hidden" name="reopen" value="1" />
                  <button className="inline-flex min-h-9 items-center gap-1 font-medium text-accent hover:underline">
                    <RotateCcw className="size-3.5" aria-hidden /> Reopen
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** The side card: every open thread on this tenant, what it's pinned to, and whose turn it is. */
export function CommentsCard({ c, label, first }: { c: CommentCtx; label: (a: Anchor) => string; first: string }) {
  const open = c.threads.filter((t) => !t.resolved);
  const resolved = c.threads.length - open.length;
  const who = (by: string) => (by === c.ctx.me ? "You" : by);
  return (
    <section id="comments" aria-labelledby="comments-title" className="card scroll-mt-24">
      <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3">
        <h2 id="comments-title" className="text-[17px] font-semibold">
          Comments {open.length > 0 && <span className="text-muted tabular-nums">· {open.length} open</span>}
        </h2>
        <Link href={hrefFor(c, "tenant")} scroll={false} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-accent hover:underline">
          <MessageCirclePlus className="size-4" aria-hidden /> On {first}
        </Link>
      </div>
      {open.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted">
          No open comments. Use the <MessageCirclePlus className="inline size-4 align-[-3px]" aria-label="comment" /> on any invoice, payment or email to ask{" "}
          {c.ctx.colleague} about it.
        </p>
      ) : (
        <ul>
          {open.map((t) => {
            const last = t.replies.at(-1) ?? t.root;
            const yourTurn = last.by !== c.ctx.me;
            return (
              <li key={t.root.id} className="border-b border-row last:border-0">
                <Link href={hrefFor(c, t.anchor)} scroll={false} className={cn("flex gap-3 px-5 py-3 hover:bg-ground", c.open === t.anchor && "bg-ai")}>
                  <Avatar name={t.root.by} size={28} />
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="text-[13px] text-muted">
                      {who(t.root.by)} on <b className="font-medium text-ink">{label(t.anchor)}</b> · {when(t.lastAt)}
                    </div>
                    <p className="line-clamp-2">{t.root.text}</p>
                    <div className="mt-0.5 text-[13px] text-muted">
                      {t.replies.length ? `${t.replies.length} ${t.replies.length === 1 ? "reply" : "replies"} · ` : ""}
                      {yourTurn ? <span className="font-medium text-warn-ink">Waiting for you</span> : `Waiting for ${c.ctx.colleague}`}
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {resolved > 0 && <p className="border-t border-line px-5 py-2.5 text-[13px] text-muted">{resolved} resolved: open their pin to see them.</p>}
    </section>
  );
}

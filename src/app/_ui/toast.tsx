"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";

/**
 * The dark toast at the bottom: "Sent to Karen Nowak and logged. Jonas can see it." with
 * Undo. Undo is a form (a server action) passed in by the page, so it works without JS.
 */
export function Toast(props: { text: string; dismissHref: string; top?: boolean; children?: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setOpen(false), 10_000);
    return () => clearTimeout(t);
  }, [props.text]);
  if (!open) return null;
  return (
    <div role="status" className={`pointer-events-none fixed inset-x-0 z-[60] flex justify-center px-4 ${props.top ? "top-4" : "bottom-6"}`}>
      <div className="pointer-events-auto flex max-w-xl items-center gap-3 rounded-full bg-primary py-2 pr-2 pl-5 text-sm text-white shadow-[0_8px_30px_rgba(23,24,27,0.25)]">
        <span className="py-2">{props.text}</span>
        {props.children}
        <Link href={props.dismissHref} scroll={false} aria-label="Dismiss" className="grid size-11 shrink-0 place-items-center rounded-full text-white/70 hover:text-white">
          <X className="size-4" aria-hidden />
        </Link>
      </div>
    </div>
  );
}

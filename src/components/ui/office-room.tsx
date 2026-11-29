import * as React from "react";
import { cn } from "@/lib/utils";
import "./piece-motion.css";

/**
 * A ROOM of the office (docs/lego/SPEC.md, Appendix B): a tiled floor, a small sign with the room's name, a plant, and the desks. `columns` is how many desks sit in a row on a phone: agents two,
 * people three. Nothing here is hover-only and nothing scrolls sideways.
 */
export function OfficeRoom({ name, count, columns = 2, children, className }: { name: string; count?: number; columns?: 2 | 3; children: React.ReactNode; className?: string }) {
  return (
    <section aria-label={name} className={cn("relative overflow-hidden rounded-2xl border border-border bg-surface-1", className)}>
      <header className="flex items-center justify-between gap-2 px-3 pt-3">
        <h3 className="inline-flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-1.5 text-sm font-bold ring-1 ring-border">
          {name}
          {count !== undefined ? <span className="text-fg-muted">{count}</span> : null}
        </h3>
        <Plant />
      </header>
      <div className={cn("zk-floor mt-2 grid gap-2 p-3", columns === 3 ? "grid-cols-3" : "grid-cols-2")}>{children}</div>
    </section>
  );
}

/** A small plant in a pot: leaves in the green of «done», a pot in the panel's own line colour. */
export function Plant({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 40" width="26" height="32" aria-hidden className={cn("shrink-0", className)}>
      <path d="M16 24 C16 14 10 10 5 9 C6 16 9 22 16 24 Z" className="fill-ok" />
      <path d="M16 24 C16 12 22 7 27 6 C26 15 22 22 16 24 Z" className="fill-ok/80" />
      <path d="M16 24 C14 16 15 9 16 3 C18 10 18 17 16 24 Z" className="fill-ok" />
      <path d="M8 25 H24 L22 38 H10 Z" className="fill-muted" />
    </svg>
  );
}

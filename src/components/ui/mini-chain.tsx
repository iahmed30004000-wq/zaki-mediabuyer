import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { FAMILY_TONE, ON_TONE } from "./piece-tones";
import type { PieceFamily, PieceState } from "./piece";

/**
 * The chain of a task in one small row: a coloured square per piece, each with its icon (docs/lego/SPEC.md, Appendix B · the task card). A switched-off piece is faded, a running one has a lit
 * ring, a stopped one a red one. More than `max` squares fold into «+N». Squares are 28px: this is a picture of the chain, the tap is on the card.
 */
export interface MiniPiece {
  family: PieceFamily;
  icon: LucideIcon;
  state?: PieceState;
  label?: string;
}

export function MiniChain({ pieces, max = 9, className }: { pieces: readonly MiniPiece[]; max?: number; className?: string }) {
  const shown = pieces.length > max ? pieces.slice(0, max - 1) : pieces;
  const more = pieces.length - shown.length;
  return (
    <ul className={cn("flex flex-wrap items-center gap-1", className)} aria-label={`${pieces.length} قطعة`}>
      {shown.map((p, i) => {
        const Icon = p.icon;
        return (
          <li
            key={i}
            title={p.label}
            data-state={p.state ?? "resting"}
            className={cn(
              "relative grid size-7 place-items-center rounded-lg",
              FAMILY_TONE[p.family].bg,
              ON_TONE[p.family],
              p.state === "off" && "opacity-40 saturate-50",
              p.state === "running" && "ring-2 ring-info ring-offset-1 ring-offset-surface",
              p.state === "stopped" && "ring-2 ring-danger ring-offset-1 ring-offset-surface",
              p.state === "waiting" && "ring-2 ring-warn ring-offset-1 ring-offset-surface",
              p.state === "done" && "ring-2 ring-ok ring-offset-1 ring-offset-surface",
            )}
          >
            <Icon className="size-4" aria-hidden />
          </li>
        );
      })}
      {more > 0 ? <li className="grid h-7 min-w-7 place-items-center rounded-lg bg-surface-2 px-1.5 text-sm font-bold text-fg-muted">+{more}</li> : null}
    </ul>
  );
}

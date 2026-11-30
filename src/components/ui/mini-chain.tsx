import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { MotionIcon } from "@/components/ui/motion";
import { beltPercent, pieceMotionClass, pieceMotionOf, type PieceFx } from "./motion/task-card-motion";
import { FAMILY_TONE, ON_TONE } from "./piece-tones";
import type { PieceFamily, PieceState } from "./piece";
import type { Lamp } from "@/core/run-state";

/**
 * The chain of a task in one small row: a coloured square per piece, each with its icon (docs/lego/SPEC.md, Appendix B · the task card). A switched-off piece is faded, a running one has a lit
 * ring, a stopped one a red one. More than `max` squares fold into «+N». Squares are 28px: this is a picture of the chain, the tap is on the card.
 *
 * With `motion` the chain MOVES with a real run (lane W4-task-card-motion): the running piece rings and its icon works, the current flows through the done pieces, the pieces named in `just`
 * flip in once, the piece in `zap` sparks (only pass it when Claude has really taken that step), and `belt` draws the striped belt under the row. Without `motion` it is exactly as before.
 */
export interface MiniPiece {
  family: PieceFamily;
  /** the icon of the piece; a piece may carry `text` (its number) instead */
  icon?: LucideIcon;
  /** the catalog's name of the icon (`Calculator`, `Bell` …): the running piece then plays its own motion */
  iconName?: string;
  /** a short text in the square when there is no icon (the step's number) */
  text?: string;
  state?: PieceState;
  label?: string;
}

export interface MiniMotion {
  /** the run is going: the current flows through the done pieces, the belt moves */
  live: boolean;
  /** the indexes of the pieces that have just finished (flip in once) */
  just?: readonly number[];
  /** the index of the piece Claude has taken (sparks); `null`/absent = none */
  zap?: number | null;
  /** draw the striped belt under the row */
  belt?: boolean;
}

const LAMP_OF: Record<PieceState, Lamp> = { resting: "off", selected: "off", off: "off", running: "run", done: "done", stopped: "fail", waiting: "wait" };

function Square({ p, index, motion }: { p: MiniPiece; index: number; motion?: MiniMotion }) {
  const Icon = p.icon;
  const fx: PieceFx | null = motion ? { just: motion.just?.includes(index) ?? false, zap: motion.zap === index, flow: motion.live } : null;
  const pm = motion ? pieceMotionOf(LAMP_OF[p.state ?? "resting"]) : null;
  const running = p.state === "running";
  return (
    <li
      title={p.label}
      data-state={p.state ?? "resting"}
      style={motion ? ({ "--zk-d": `${(index * 0.14).toFixed(2)}s` } as React.CSSProperties) : undefined}
      className={cn(
        "relative grid size-7 place-items-center rounded-lg",
        FAMILY_TONE[p.family].bg,
        ON_TONE[p.family],
        p.state === "off" && "opacity-40 saturate-50",
        p.state === "running" && "ring-2 ring-info ring-offset-1 ring-offset-surface",
        p.state === "stopped" && "ring-2 ring-danger ring-offset-1 ring-offset-surface",
        p.state === "waiting" && "ring-2 ring-warn ring-offset-1 ring-offset-surface",
        p.state === "done" && "ring-2 ring-ok ring-offset-1 ring-offset-surface",
        pm && fx ? pieceMotionClass(pm, fx) : "",
      )}
    >
      {p.iconName ? (
        <MotionIcon icon={p.iconName} active={!!motion && running} className="size-4" />
      ) : Icon ? (
        <Icon className="size-4" aria-hidden />
      ) : (
        <span aria-hidden className="text-sm font-bold leading-none tabular-nums">
          {p.text}
        </span>
      )}
    </li>
  );
}

export function MiniChain({ pieces, max = 9, className, motion }: { pieces: readonly MiniPiece[]; max?: number; className?: string; motion?: MiniMotion }) {
  const shown = pieces.length > max ? pieces.slice(0, max - 1) : pieces;
  const more = pieces.length - shown.length;
  const list = (
    <ul className={cn("flex flex-wrap items-center gap-1", motion?.belt ? undefined : className)} aria-label={`${pieces.length} قطعة`}>
      {shown.map((p, i) => (
        <Square key={i} p={p} index={i} {...(motion ? { motion } : {})} />
      ))}
      {more > 0 ? <li className="grid h-7 min-w-7 place-items-center rounded-lg bg-surface-2 px-1.5 text-sm font-bold text-fg-muted">+{more}</li> : null}
    </ul>
  );
  if (!motion?.belt) return list;
  const pct = beltPercent(pieces.map((p) => ({ lamp: LAMP_OF[p.state ?? "resting"] })));
  if (pct === null) return list;
  const tone = pieces.some((p) => p.state === "stopped") ? "danger" : pieces.some((p) => p.state === "waiting") && !pieces.some((p) => p.state === "running") ? "warn" : "info";
  return (
    <div className={className}>
      {list}
      <b aria-hidden className="zk-mtrack" data-tone={tone} data-live={motion.live && tone === "info" ? "on" : "off"}>
        <s style={{ "--zk-p": `${pct}%` } as React.CSSProperties} />
      </b>
    </div>
  );
}

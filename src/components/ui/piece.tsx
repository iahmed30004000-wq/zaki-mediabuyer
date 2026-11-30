"use client";

import * as React from "react";
import { AlertTriangle, Check, Hourglass, Plug, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FamilyKey } from "@/core/pieces";
import { Tap } from "./tap";
import { FAMILY_TONE, ON_TONE, type ToneKey } from "./piece-tones";
import "./piece-motion.css";

/**
 * THE PIECE (docs/lego/SPEC.md, Appendix B · D86). One coloured block that reads as one plain Arabic sentence. The words that can change are `WordChip`s inside it; a tap on the
 * piece (anywhere that is not a chip) selects it. The icon tile sits at the start, the verb is heavy, the doer is a round badge on the end corner, and a small tab of the piece above plugs
 * into the socket of the one below (`joint`). Depth is the edge of a key, never a blur. Phone first: sentences are never under 14px and wrap with their chips.
 *
 *   <Piece family="get" icon={BookOpen} verb="اقرا" joint="bottom" doer={<Character .../>}>
 *     <WordChip>الطلبات</WordChip> من <WordChip>نظام الطلبات</WordChip>
 *   </Piece>
 *
 * States: resting · selected · off · running · done (with `result`) · stopped (with `result`) · waiting (for the owner).
 */
export const PIECE_STATES = ["resting", "selected", "off", "running", "done", "stopped", "waiting"] as const;
export type PieceState = (typeof PIECE_STATES)[number];

export const PIECE_STATE_AR: Record<PieceState, string> = {
  resting: "جاهزة",
  selected: "مختارة",
  off: "مطفية",
  running: "عم تشتغل",
  done: "خلصت",
  stopped: "وقفت",
  waiting: "ناطرة قرارك",
};

export type PieceFamily = ToneKey;
const FamilyContext = React.createContext<PieceFamily>("get");
export const usePieceFamily = (): PieceFamily => React.useContext(FamilyContext);

export type Joint = "none" | "top" | "bottom" | "both";

export interface PieceProps {
  family: PieceFamily;
  icon: LucideIcon;
  /** the heavy word at the start of the sentence */
  verb: string;
  /** the rest of the sentence: words and `WordChip`s */
  children?: React.ReactNode;
  /** the small second line («وإذا رفضت: …») */
  tail?: React.ReactNode;
  state?: PieceState;
  /** the one-line result under a finished or stopped piece */
  result?: string;
  /** the character on the end corner */
  doer?: React.ReactNode;
  /** the doer cannot reach this piece's system: a red ring on the badge */
  doerCut?: boolean;
  /** what is said when the badge is tapped («بدّل المنفّذ») */
  doerLabel?: string;
  onDoerTap?: () => void;
  /** which tabs show: the one that plugs into the piece below (`bottom`), the socket for the one above (`top`) */
  joint?: Joint;
  /** just added: it snaps in once */
  fresh?: boolean;
  onTap?: () => void;
  /** something at the top end of the piece (the switch of a rule): it stays out of the tap that selects the piece */
  aside?: React.ReactNode;
  /** a small number on the corner (the number of the step on the job map: what the owner says to an agent) */
  badge?: string;
  /** the sentence read whole, for a screen reader */
  label?: string;
  className?: string;
}

const STATE_BADGE: Partial<Record<PieceState, { icon: LucideIcon; cls: string }>> = {
  done: { icon: Check, cls: "bg-ok text-ok-fg" },
  stopped: { icon: AlertTriangle, cls: "bg-danger text-danger-fg" },
  waiting: { icon: Hourglass, cls: "bg-warn text-warn-fg zk-wait" },
};

export function Piece({ family, icon: Icon, verb, children, tail, state = "resting", result, doer, doerCut = false, doerLabel, onDoerTap, joint = "none", fresh = false, onTap, badge: number, aside, label, className }: PieceProps) {
  const tone = FAMILY_TONE[family];
  const on = ON_TONE[family];
  const badge = STATE_BADGE[state];
  const BadgeIcon = badge?.icon;
  const off = state === "off";
  const select = (e: React.MouseEvent) => {
    if (!onTap) return;
    if ((e.target as HTMLElement).closest("button")) return;
    onTap();
  };
  return (
    <FamilyContext.Provider value={family}>
      <div
        role="group"
        aria-label={label ?? `${verb} — ${PIECE_STATE_AR[state]}`}
        aria-busy={state === "running" || undefined}
        data-state={state}
        onClick={select}
        className={cn(
          "relative flex items-start gap-3 rounded-2xl px-3 pb-3 pt-3 shadow-key transition-transform duration-100",
          tone.bg,
          on,
          onTap && "cursor-pointer active:translate-y-0.5 active:shadow-key-down",
          state === "selected" && "outline outline-[3px] outline-offset-2 outline-fg",
          state === "waiting" && "outline-dashed outline-2 outline-offset-2 outline-warn",
          state === "stopped" && "outline outline-2 outline-offset-2 outline-danger",
          off && "opacity-90 saturate-0",
          fresh && "zk-snap",
          doer ? "pe-9" : "",
          className,
        )}
      >
        {/* the socket for the piece above: the page shows through, the tab of that piece plugs into it */}
        {joint === "top" || joint === "both" ? <span aria-hidden className="absolute start-10 top-0 h-2 w-8 rounded-b-lg bg-[rgb(var(--zk-socket,var(--surface)))]" /> : null}
        {joint === "bottom" || joint === "both" ? <span aria-hidden className={cn("absolute -bottom-5 start-10 z-10 h-6 w-8 rounded-b-lg", tone.tab, off && "opacity-90 saturate-0")} /> : null}

        <span className="relative mt-0.5 grid size-11 shrink-0 place-items-center rounded-xl bg-accent-fg/15">
          <Icon className="size-6" aria-hidden />
          {state === "running" ? (
            <span aria-hidden className="absolute -bottom-1 flex gap-0.5 rounded-full bg-surface-1 px-1.5 py-1">
              <i className="zk-dot block size-1.5 rounded-full bg-info" />
              <i className="zk-dot block size-1.5 rounded-full bg-info" />
              <i className="zk-dot block size-1.5 rounded-full bg-info" />
            </span>
          ) : null}
          {badge && BadgeIcon ? (
            <span aria-hidden className={cn("absolute -start-2 -top-2 grid size-6 place-items-center rounded-full ring-2 ring-surface", badge.cls)}>
              <BadgeIcon className="size-3.5" />
            </span>
          ) : null}
        </span>

        {number ? (
          <span dir="ltr" className="absolute -top-2.5 end-3 rounded-full bg-surface-1 px-2 text-sm font-extrabold tabular-nums text-fg-muted ring-1 ring-border">
            {number}
          </span>
        ) : null}
        {aside ? <div className="absolute end-2 top-2 z-10">{aside}</div> : null}
        <div className={cn("min-w-0 flex-1", aside && "pe-14")}>
          <p className="text-base leading-[2.75rem]">
            <span className={cn("font-display font-extrabold", off && "line-through")}>{verb}</span> {children}
          </p>
          {tail ? <p className="-mt-1.5 text-sm leading-[2.5rem] opacity-95">{tail}</p> : null}
          {result && (state === "done" || state === "stopped") ? <p className="mt-1 rounded-lg bg-accent-fg/15 px-2.5 py-1.5 text-sm">{result}</p> : null}
        </div>

        {doer ? (
          <Tap
            aria-label={doerLabel ?? "بدّل المنفّذ"}
            disabled={!onDoerTap}
            onClick={(e) => {
              e.stopPropagation();
              onDoerTap?.();
            }}
            className={cn("absolute -bottom-3.5 -end-2 z-20 grid size-12 place-items-center rounded-full bg-surface-1 ring-2 after:absolute after:-inset-1 after:content-['']", doerCut ? "ring-danger" : "ring-surface")}
          >
            {doer}
            {doerCut ? (
              <span aria-hidden className="absolute -start-1 -top-1 grid size-5 place-items-center rounded-full bg-danger text-danger-fg">
                <Plug className="size-3" />
              </span>
            ) : null}
          </Tap>
        ) : null}
      </div>
    </FamilyContext.Provider>
  );
}

/**
 * A word that can change (a «white chip»): 36px high, 44px to touch (an invisible edge around it), wrapping with the sentence, nothing depends on hover. Its ink is the colour of the piece it is in.
 * `empty` is a chip nobody filled («…»), `open` the one whose list is open, `pop` pops it once (the word just changed). Without `onClick` it is only a word.
 */
export function WordChip({ children, empty = false, open = false, pop = false, onClick, disabled, label, className }: { children: React.ReactNode; empty?: boolean; open?: boolean; pop?: boolean; onClick?: () => void; disabled?: boolean; label?: string; className?: string }) {
  const family = usePieceFamily();
  const ink = FAMILY_TONE[family].chipInk;
  const look = empty ? "border-2 border-dashed border-current bg-accent-fg/10 text-current" : cn("bg-surface-1 shadow-key-line-down", ink);
  const base = cn("relative mx-1.5 my-0.5 inline-flex h-9 min-w-11 max-w-full items-center justify-center rounded-xl px-3 align-middle text-sm font-bold leading-none", look, open && "ring-2 ring-fg ring-offset-2 ring-offset-transparent", pop && "zk-pop", className);
  if (!onClick) return <span className={base}>{children}</span>;
  return (
    <Tap aria-label={label} aria-expanded={open || undefined} disabled={disabled} onClick={onClick} className={cn(base, "after:absolute after:-inset-x-1 after:-inset-y-1 after:content-[''] active:translate-y-px")}>
      {children}
    </Tap>
  );
}

/** A chain of pieces: they sit one under the other with a small gap the tabs cross; the page colour behind the sockets can be told with `socket`. */
export function PieceChain({ children, className, socket = "surface" }: { children: React.ReactNode; className?: string; socket?: "surface" | "surface-1" }) {
  return (
    <div className={cn("flex flex-col gap-3", className)} style={{ ["--zk-socket" as string]: `var(--${socket})` }}>
      {children}
    </div>
  );
}

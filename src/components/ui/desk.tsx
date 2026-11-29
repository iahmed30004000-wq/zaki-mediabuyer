import * as React from "react";
import { Coffee, Plug, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Character, type CharacterKind, type CharacterState } from "./character";
import { Tap } from "./tap";
import "./piece-motion.css";

/**
 * A DESK (docs/lego/SPEC.md, Appendix B · the office): a small scene — a chair, the character behind a desk, a monitor whose screen is the state colour and shows the icon of the piece he is on,
 * three bouncing dots while he works, a mug. Under it, the name on a plate and ONE line in plain words. An inactive actor is an empty chair at a dim desk; a cut link is a red plug badge.
 * The whole desk is one tap (it opens the desk sheet). Agents sit two to a row and people three (the room says how many), so the scene scales with its width.
 */
const SCREEN: Record<CharacterState, string> = {
  working: "bg-ok",
  waiting: "bg-warn",
  cut: "bg-danger",
  ready: "bg-surface-1",
  off: "bg-muted",
};
const SCREEN_INK: Record<CharacterState, string> = { working: "text-ok-fg", waiting: "text-warn-fg", cut: "text-danger-fg", ready: "text-fg-muted", off: "text-fg-muted" };

export interface DeskProps {
  name: string;
  /** one line in plain words: «عم يقرا من …» · «ناطر موافقتك» · «مقطوع عن …» · «جاهز» · «موقوف» */
  line: string;
  kind: CharacterKind;
  tone?: number;
  state: CharacterState;
  /** the icon of the piece he is on */
  icon?: LucideIcon;
  /** nobody is sitting: an empty chair, a dim desk */
  inactive?: boolean;
  /** he cannot reach a system: the red plug */
  cut?: boolean;
  onTap?: () => void;
  className?: string;
}

export function Desk({ name, line, kind, tone = 1, state, icon: Icon, inactive = false, cut = false, onTap, className }: DeskProps) {
  const shown: CharacterState = inactive ? "off" : state;
  const body = (
    <>
      <div className={cn("relative aspect-[5/4] w-full overflow-hidden rounded-2xl border border-border bg-surface-2", inactive && "opacity-60")}>
        {/* the chair back, behind him */}
        <span aria-hidden className="absolute inset-x-0 mx-auto top-[18%] h-[50%] w-[42%] rounded-t-2xl bg-muted/70" />
        {inactive ? null : (
          <span className="absolute inset-x-0 top-[4%] mx-auto w-[38%]">
            <Character kind={kind} tone={tone} state={shown} size={64} className="h-auto w-full" />
          </span>
        )}
        {/* the desk: it hides his lower half */}
        <span aria-hidden className="absolute inset-x-[5%] bottom-[9%] h-[36%] rounded-xl border border-border bg-surface-1" />
        <span aria-hidden className="absolute inset-x-[12%] bottom-[2%] flex h-[10%] justify-between"><i className="block w-2 rounded-b bg-border" /><i className="block w-2 rounded-b bg-border" /></span>
        {/* the monitor: its screen is the state, with the icon of what he is on */}
        <span aria-hidden className={cn("absolute bottom-[36%] end-[9%] grid h-[26%] w-[27%] place-items-center rounded-md border-2 border-fg/70", SCREEN[shown], SCREEN_INK[shown])}>
          {Icon && !inactive ? <Icon className="size-4" /> : null}
        </span>
        {shown === "working" ? (
          <span aria-hidden className="absolute bottom-[64%] end-[10%] flex w-fit gap-1 rounded-full bg-surface-1 px-2 py-1.5">
            <i className="zk-dot block size-1.5 rounded-full bg-ok" />
            <i className="zk-dot block size-1.5 rounded-full bg-ok" />
            <i className="zk-dot block size-1.5 rounded-full bg-ok" />
          </span>
        ) : null}
        <Coffee aria-hidden className="absolute bottom-[16%] start-[12%] size-4 text-fg-muted" />
        {cut ? (
          <span aria-hidden className="absolute end-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-danger text-danger-fg">
            <Plug className="size-4" />
          </span>
        ) : null}
      </div>
      <span className="mt-1.5 block w-full text-center">
        <span className="mx-auto block max-w-full truncate rounded-md bg-surface-1 px-2 py-0.5 text-sm font-bold ring-1 ring-border">{name}</span>
        <span className="mt-1 line-clamp-2 block text-sm leading-5 text-fg-muted">{line}</span>
      </span>
    </>
  );
  const label = `${name}: ${line}`;
  return onTap ? (
    <Tap onClick={onTap} aria-label={label} className={cn("block w-full min-w-0 text-start", className)}>
      {body}
    </Tap>
  ) : (
    <div role="group" aria-label={label} className={cn("block w-full min-w-0", className)}>
      {body}
    </div>
  );
}

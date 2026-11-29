import * as React from "react";
import { cn } from "@/lib/utils";
import { CAT_FILL, CAT_FILL_SOFT, CAT_STROKE, catIndex } from "./piece-tones";
import "./piece-motion.css";

/**
 * A CHARACTER (docs/lego/SPEC.md, Appendix B): who does a piece, drawn small. An agent is a rounded-square head with a dark visor, two eyes and an antenna whose lamp is the state; a person is a
 * round head in a light tint of their colour with two eyes and a small smile, and shoulders in the colour; the owner wears a small crown. Eyes blink now and then (not under reduced motion).
 * No photos, no initials, no logos, no likeness of any figure. A cut link is a worried face inside a red ring. Colours are theme tokens only.
 *
 * The lamp: working = green · waiting = orange · cut = red · ready = white · off = grey (the character fades).
 */
export const CHARACTER_STATES = ["working", "waiting", "cut", "ready", "off"] as const;
export type CharacterState = (typeof CHARACTER_STATES)[number];
export type CharacterKind = "agent" | "person" | "owner";

const LAMP: Record<CharacterState, string> = {
  working: "fill-ok",
  waiting: "fill-warn",
  cut: "fill-danger",
  ready: "fill-white stroke-fg-muted",
  off: "fill-muted",
};

export interface CharacterProps {
  kind: CharacterKind;
  /** 1…6: the categorical colour of this character */
  tone?: number;
  state?: CharacterState;
  /** px, square. Default 44. */
  size?: number;
  /** read aloud (e.g. the name); without it the character is decoration */
  title?: string;
  className?: string;
}

export function Character({ kind, tone = 1, state = "ready", size = 44, title, className }: CharacterProps) {
  const i = catIndex(tone);
  const cut = state === "cut";
  const body = CAT_FILL[i]!;
  return (
    <svg
      viewBox="0 0 64 72"
      width={size}
      height={size * (72 / 64)}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={cn("shrink-0", state === "off" && "opacity-50", className)}
    >
      {cut ? <circle cx="32" cy="38" r="33" className="fill-none stroke-danger" strokeWidth="3" /> : null}
      {kind === "agent" ? (
        <g>
          <line x1="32" y1="14" x2="32" y2="6" className={cn(CAT_STROKE[i])} strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="32" cy="5" r="4" className={LAMP[state]} strokeWidth="1.5" />
          <rect x="20" y="47" width="24" height="20" rx="8" className={body} />
          <rect x="13" y="14" width="38" height="32" rx="10" className={body} />
          <rect x="18" y="21" width="28" height="16" rx="8" className="fill-scrim" />
          <g className="zk-blink">
            {cut ? (
              <>
                <circle cx="26" cy="29" r="3" className="fill-white" />
                <circle cx="38" cy="29" r="3" className="fill-white" />
                <path d="M22 23 L29 25.5 M42 23 L35 25.5" className="stroke-white" strokeWidth="1.6" strokeLinecap="round" fill="none" />
              </>
            ) : (
              <>
                <ellipse cx="26" cy="29" rx="2.8" ry="3.4" className="fill-white" />
                <ellipse cx="38" cy="29" rx="2.8" ry="3.4" className="fill-white" />
              </>
            )}
          </g>
        </g>
      ) : (
        <g>
          <path d="M8 72 C8 56 19 50 32 50 C45 50 56 56 56 72 Z" className={body} />
          <circle cx="32" cy="29" r="15" className={cn(CAT_FILL_SOFT[i], CAT_STROKE[i])} strokeWidth="2" />
          <g className="zk-blink">
            <circle cx="26.5" cy="28" r={cut ? 2.4 : 1.9} className="fill-fg" />
            <circle cx="37.5" cy="28" r={cut ? 2.4 : 1.9} className="fill-fg" />
          </g>
          {cut ? (
            <>
              <path d="M22.5 22.5 L29 24.5 M41.5 22.5 L35 24.5" className="stroke-fg" strokeWidth="1.6" strokeLinecap="round" fill="none" />
              <path d="M27 37 Q32 33.5 37 37" className="stroke-fg" strokeWidth="1.8" strokeLinecap="round" fill="none" />
            </>
          ) : (
            <path d="M27 34 Q32 38.5 37 34" className="stroke-fg" strokeWidth="1.8" strokeLinecap="round" fill="none" />
          )}
          {kind === "owner" ? <path d="M22 16 L24.5 7 L29 12.5 L32 5.5 L35 12.5 L39.5 7 L42 16 Z" className="fill-warn stroke-fg" strokeWidth="1" strokeLinejoin="round" /> : null}
          {/* the lamp of a person is a small dot on the shoulder */}
          <circle cx="50" cy="60" r="3.2" className={LAMP[state]} strokeWidth="1.2" />
        </g>
      )}
    </svg>
  );
}

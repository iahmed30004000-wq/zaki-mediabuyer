import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * A GOAL BAR (docs/lego/SPEC.md · L1/L8): what a goal is called, how far we are, a tick where we should be by now, and the pace line («لازم 620 باليوم، وإحنا على 540»).
 * Every number is nullable: nothing known is «—», never a zero and never a guess. The bar is green when ahead, blue on pace, orange when behind (colour tells a state and nothing else);
 * the fill grows with a transform, not a width. The source badge and its «ليش؟» come from the caller (`source`) — the same badge every number on the site has.
 */
export type GoalState = "ahead" | "onpace" | "behind";
export const GOAL_STATE_AR: Record<GoalState, string> = { ahead: "قدّام", onpace: "ماشيين صح", behind: "متأخرين" };
const FILL: Record<GoalState, string> = { ahead: "bg-ok", onpace: "bg-info", behind: "bg-warn" };

const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
export const goalNumber = (n: number | null | undefined, unit?: string | null): string => (n === null || n === undefined || !Number.isFinite(n) ? "—" : `${nf.format(n)}${unit ? ` ${unit}` : ""}`);

export interface GoalBarProps {
  name: string;
  reached: number | null;
  target: number | null;
  /** where we should be by now (the tick); null = unknown */
  expected?: number | null;
  unit?: string | null;
  state: GoalState | null;
  /** «لازم 620 باليوم، وإحنا على 540» — built by the caller from `src/core/goals.ts`; null shows «—» */
  pace?: string | null;
  /** the period in words: «هالأسبوع» */
  period?: string;
  /** the source badge with its «ليش؟» */
  source?: React.ReactNode;
  className?: string;
}

const pct = (n: number | null | undefined, of: number | null): number | null => (n === null || n === undefined || of === null || of <= 0 ? null : Math.max(0, Math.min(1, n / of)));

export function GoalBar({ name, reached, target, expected, unit, state, pace, period, source, className }: GoalBarProps) {
  const done = pct(reached, target);
  const tick = pct(expected, target);
  return (
    <section aria-label={name} className={cn("rounded-2xl border border-border bg-surface-1 p-4", className)}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 font-display text-lg font-extrabold">{name}</h3>
        {state ? <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-sm font-bold", state === "ahead" ? "bg-ok/15 text-ok" : state === "onpace" ? "bg-info/15 text-info" : "bg-warn/15 text-warn")}>{GOAL_STATE_AR[state]}</span> : null}
      </div>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm text-fg-muted">
        <span className="font-display text-xl font-extrabold text-fg">{goalNumber(reached)}</span>
        <span>من {goalNumber(target, unit)}</span>
        {period ? <span>· {period}</span> : null}
      </p>
      <div className="relative mt-3 h-3 overflow-hidden rounded-full bg-tape" role="img" aria-label={done === null ? "ما في رقم لسا" : `${Math.round(done * 100)}٪`}>
        {done !== null ? <span className={cn("absolute inset-0 origin-[right_center] rounded-full motion-reduce:transition-none", state ? FILL[state] : "bg-fg-muted")} style={{ transform: `scaleX(${done})`, transition: "transform 400ms ease-out" }} /> : null}
        {tick !== null ? <span aria-hidden className="absolute inset-y-0 w-0.5 bg-fg" style={{ insetInlineStart: `${tick * 100}%` }} /> : null}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className={cn("min-w-0", pace ? "text-fg" : "text-fg-muted")}>{pace ?? "—"}</p>
        {source}
      </div>
    </section>
  );
}

"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { stretchAfter, type StripStep } from "@/core/light-strip";
import { NOT_CONFIRMED, NO_PROOF } from "@/core/run-state";
import { cn } from "@/lib/utils";
import { Lamp } from "./lamp";
import { Diodes } from "./light-strip";
import { MotionIcon } from "./motion";
import { justCompleted, motionOfLamp, runPieceClass } from "./motion/run-motion";

export interface RunStepRow extends StripStep {
  /** the step's number in the run, from 1 */
  n?: number;
  title: string;
  /** the name of the step's piece icon (`PIECE_ICONS`): while the step really runs it does its work (the cursor clicks, the broom sweeps) */
  icon?: string | null;
  /** a line under the title (what the step did, who it waits on) */
  note?: string | null;
  /** when it happened, already written («09:12» · «قبل 4 دقايق») */
  time?: string | null;
  /** why it stopped, in a sentence — never a code */
  error?: string | null;
  /** D209 · ج: what the agent gave to show the step really happened (a link, a number, a short sentence) */
  proof?: string | null;
  /** extra content under the lines (a button that fixes it) */
  action?: ReactNode;
}

const NONE: ReadonlySet<string> = new Set();

/**
 * The steps (or pieces) that finished since the render before: they flip in once, for 0.7 s, then go quiet. The first render flips nothing — a page that opens on a finished run is calm.
 * `states` is id → state word ("done" is the finished one); the run data is the only source, so nothing moves that did not really finish.
 */
export function useJustCompleted(states: Readonly<Record<string, string>>): ReadonlySet<string> {
  const prev = useRef<Readonly<Record<string, string>> | null>(null);
  const [just, setJust] = useState<ReadonlySet<string>>(NONE);
  const key = Object.keys(states)
    .map((id) => `${id}=${states[id]}`)
    .join("|");
  useEffect(() => {
    const fresh = justCompleted(prev.current, states);
    prev.current = states;
    setJust(fresh.length ? new Set(fresh) : NONE);
    if (!fresh.length) return;
    const t = setTimeout(() => setJust(NONE), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the content of `states`
  }, [key]);
  return just;
}

/**
 * THE VERTICAL ROPE (docs/rebuild-v6/03-look.md §6): for every step a lamp (18) and a strip of tape under it, and beside them the number, the title, the note,
 * the time and the error. The tape behind a finished step glows green, behind the running one the diodes chase; the last step has no tape under it.
 * A step that has not come yet (`off`) is quiet. It shows what the run did — it never guesses, and an inferred step has no halo.
 */
export function RunSteps({ steps, label, className }: { steps: readonly RunStepRow[]; label: string; className?: string }) {
  const just = useJustCompleted(Object.fromEntries(steps.map((s) => [s.id, s.lamp])));
  return (
    <ol aria-label={label} className={cn("m-0 flex list-none flex-col p-0", className)}>
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        const quiet = s.lamp === "off";
        const motion = motionOfLamp(s.lamp);
        return (
          <li key={s.id} className="grid grid-cols-[28px_minmax(0,1fr)] gap-3">
            <div aria-hidden className="flex flex-col items-center">
              <span className={cn("relative mt-1 grid shrink-0 place-items-center text-info", runPieceClass(motion), just.has(s.id) && "rm-just")}>
                {motion === "running" ? <span className="rm-ring rm-ring-dot" /> : null}
                {motion === "failed" ? <span className="rm-spark rm-zap-dot" /> : null}
                <Lamp state={s.lamp} size={18} glow={!s.inferred} />
              </span>
              {last ? null : (
                <span className="my-[5px] flex min-h-7 w-2.5 flex-1 flex-col items-center justify-evenly rounded-[5px] bg-tape">
                  <Diodes stretch={stretchAfter(s)} vertical />
                </span>
              )}
            </div>
            <div className="min-w-0 pb-3.5">
              <div className="flex flex-wrap items-baseline gap-x-2">
                {s.icon ? <MotionIcon icon={s.icon} active={motion === "running"} className={cn("size-5 shrink-0 self-center", motion === "failed" ? "text-danger" : "text-fg-muted")} /> : null}
                {s.n ? <span className="font-display text-base font-bold tabular-nums text-fg-muted">{s.n}</span> : null}
                <b className={cn("text-base", quiet ? "font-medium text-fg-muted" : "font-semibold text-fg")}>{s.title}</b>
                {s.time ? <span className="font-display text-sm tabular-nums text-fg-muted">{s.time}</span> : null}
              </div>
              {s.note ? <p className="text-sm text-fg-muted">{s.note}</p> : null}
              {s.proof ? <p className="text-sm text-fg-muted">الدليل: {s.proof}</p> : null}
              {s.noProof ? <p className="text-sm font-semibold text-warn">{NO_PROOF}</p> : s.unconfirmed ? <p className="text-sm font-semibold text-fg-muted">{NOT_CONFIRMED}</p> : null}
              {s.error ? <p className="text-sm font-semibold text-danger">{s.error}</p> : null}
              {s.action ? <div className="mt-2">{s.action}</div> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

import type { ReactNode } from "react";
import type { RunState } from "@/core/bank-page";
import { cn } from "@/lib/utils";

/**
 * The LED frame of a bank video (D347): an oval frame that fades in and out (about 1.6 seconds) around the card — green while an ad of it runs, red once it has stopped, no light for a video that was never used.
 * A picture for the eye only (hidden from a screen reader: the state is said in words on the card); it stands still under «reduce motion».
 */
const FRAME: Record<RunState, string> = {
  running: "border-ok shadow-led-ok animate-led motion-reduce:animate-none",
  stopped: "border-danger shadow-led-fail animate-led motion-reduce:animate-none",
  unused: "",
};

export function LedFrame({ run, children, className }: { run: RunState | null; children: ReactNode; className?: string }) {
  const frame = run ? FRAME[run] : "";
  return (
    <div className={cn("relative min-w-0", className)}>
      {frame ? <span aria-hidden className={cn("pointer-events-none absolute -inset-0.5 z-10 rounded-[1.75rem] border-2", frame)} /> : null}
      {children}
    </div>
  );
}

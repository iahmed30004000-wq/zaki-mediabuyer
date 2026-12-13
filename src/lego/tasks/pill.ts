/**
 * LANE P3-tasks — the state pill of a card (mockup app.js:154 `liveH`, and the words `tasksLive` writes into it: «انقطعت · Claude استلم» · «خلصت …»), from the REAL state: the switch, the run's state and — only when a request for Claude is really open —
 * the «Claude استلم» word. Pure.
 */
import { OWNER_WAIT_WORD } from "@/core/owner-wait";
import type { ActorMap, Task } from "../types";
import type { CardExtra } from "./types";

export interface PillView {
  /** the pill's own classes: `pill`, plus `s-work` · `s-wait` · `s-ok` · `s-bad` */
  cls: string;
  text: string;
}

export const CLAUDE_TOOK = "انقطعت · Claude استلم";

export function pillOf(t: Pick<Task, "on" | "live">, x: Pick<CardExtra, "claudeHandoff" | "zap" | "waitOn">, A: ActorMap, o: { lap?: boolean } = {}): PillView {
  const lv = t.live ?? { s: "none" as const };
  if (!t.on) return { cls: "pill", text: "موقّفة" };
  const took = x.claudeHandoff && x.zap != null;
  switch (lv.s) {
    case "run":
      return { cls: "pill s-work", text: "شغّالة هلق" };
    case "wait": {
      if (took) return { cls: "pill s-bad", text: CLAUDE_TOOK };
      const k = x.waitOn;
      return { cls: "pill s-wait", text: k === "owner" ? OWNER_WAIT_WORD : `ناطرة ${k && A[k] ? A[k]!.n : "رد"}` };
    }
    case "ok":
      return { cls: "pill s-ok", text: `${o.lap ? "خلصت" : "اشتغلت"} ${lv.at ?? ""}`.trim() };
    case "stop":
      if (lv.note === "فاتت") return { cls: "pill", text: `فاتت ${lv.at ?? ""}`.trim() };
      return took ? { cls: "pill s-bad", text: CLAUDE_TOOK } : { cls: "pill s-bad", text: `${lv.note === "انقطعت" ? "انقطعت" : "وقفت"} ${lv.at ?? ""}`.trim() };
    default:
      return { cls: "pill", text: "ما اشتغلت لسا" };
  }
}

/** «مهمة وحدة» · «مهمتين» · «5 مهام» · «12 مهمة» (app.js:8 `tks`). */
export const tks = (n: number): string => (n === 1 ? "مهمة وحدة" : n === 2 ? "مهمتين" : n <= 10 ? `${n} مهام` : `${n} مهمة`);

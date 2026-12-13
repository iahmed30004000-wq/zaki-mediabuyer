/**
 * LANE P3-tasks — the REAL state of a task card: which run it shows, the lamp of each piece, the mockup's `Live` (`{s,i}` · app.js:154 `liveH`, replacing the simulated timers of `tasksLive`, app.js:452).
 * Everything comes from the run the site stored (`ViewRun.nodeStates`, `stepLamp`); nothing is a timer and nothing is guessed. Pure.
 */
import { addDays, ammanClock, ammanKey } from "@/core/dates";
import { isLiveRun, stepLamp, type Lamp } from "@/core/run-state";
import type { WordState } from "@/core/state-word";
import { stateOfRun, type ViewRun } from "@/core/tasks-view";
import type { WfGraph, WfNode } from "@/core/workflow";
import type { Live } from "../types";
import { currentIndex } from "./card-motion";

const pad = (n: number) => String(n).padStart(2, "0");

/** «08:14» today, «مبارح 08:14» yesterday, «23/11 08:14» before — the time of a run on the Amman clock. */
export function atWords(iso: string | null | undefined, now: Date): string | undefined {
  if (!iso) return undefined;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return undefined;
  const c = ammanClock(at);
  const t = `${pad(c.hour)}:${pad(c.minute)}`;
  const key = ammanKey(at);
  const today = ammanKey(now);
  if (key === today) return t;
  if (key === addDays(today, -1)) return `مبارح ${t}`;
  return `${key.slice(8)}/${key.slice(5, 7)} ${t}`;
}

const T = (iso: string | null | undefined) => (iso ? Date.parse(iso) : 0);

/** The run a card shows: the one that is going (the newest of them), else the latest one that started. */
export function pickRun(jobKey: string, runs: readonly ViewRun[]): ViewRun | null {
  const mine = runs.filter((r) => r.jobKey === jobKey);
  if (!mine.length) return null;
  const live = mine.filter((r) => isLiveRun(r.status)).sort((a, b) => T(b.startedAt) - T(a.startedAt));
  if (live.length) return live[0]!;
  return [...mine].sort((a, b) => T(b.startedAt) - T(a.startedAt))[0]!;
}

/** The lamp of each piece for a run (a piece the owner switched off, or a run that is not there: `off`). */
export function lampsOf(nodes: readonly Pick<WfNode, "id" | "disabled">[], run: Pick<ViewRun, "nodeStates"> | null): Lamp[] {
  return nodes.map((n) => (!run || n.disabled ? "off" : stepLamp(run.nodeStates?.[n.id])));
}

export interface CardLive {
  live: Live;
  state: WordState | null;
  cur: number | null;
  /** the piece that sparks: a request for Claude is really open and the run stopped on this piece */
  zap: number | null;
  claudeHandoff: boolean;
  waitOn: "owner" | "step" | null;
  lamps: Lamp[];
}

/**
 * The card's live state: `run` while a step runs, `wait` while the run waits (a decision of the owner, a step that stopped, a request nobody took yet), `ok` / `stop` with the time once it ended, `none` when it
 * never ran. `claudeHandoff` is true ONLY when a request for Claude is really open for the run (`run.assignee`), and then — and only then — the piece that stopped sparks.
 */
export function liveOfRun(nodes: readonly Pick<WfNode, "id" | "disabled" | "type">[], run: ViewRun | null, now: Date, claudeOpen = false, edges: WfGraph["edges"] = []): CardLive {
  const lamps = lampsOf(nodes, run);
  if (!run) return { live: { s: "none" }, state: null, cur: null, zap: null, claudeHandoff: false, waitOn: null, lamps };
  // v7 · 1-B: the drawing is given when the caller has it, so a run that waits on the owner reads the same with or without it
  const state = stateOfRun(run, { nodes: nodes as WfGraph["nodes"], edges });
  const claudeHandoff = claudeOpen || run.assignee === "claude";
  const idx = currentIndex(lamps.map((lamp) => ({ lamp })));
  const firstOpen = lamps.findIndex((l, i) => l !== "done" && !nodes[i]!.disabled);
  const at = atWords(run.finishedAt ?? run.startedAt, now);
  const stoppedAt = lamps.findIndex((l) => l === "fail");
  const stopped = state === "fail" || state === "stuck";
  const zap = claudeHandoff && stopped && stoppedAt >= 0 ? stoppedAt : null;
  if (state === "run") return { live: { s: "run", i: idx ?? Math.max(0, firstOpen) }, state, cur: idx ?? Math.max(0, firstOpen), zap: null, claudeHandoff: false, waitOn: null, lamps };
  if (state === "approval" || state === "stuck" || state === "queued") {
    const i = idx ?? Math.max(0, firstOpen);
    const waitOn = state === "approval" ? "owner" : "step";
    return { live: { s: "wait", i }, state, cur: i, zap, claudeHandoff, waitOn, lamps };
  }
  if (state === "done") return { live: { s: "ok", ...(at ? { at } : {}) }, state, cur: null, zap: null, claudeHandoff: false, waitOn: null, lamps };
  // «فاتت» and «انقطعت» are not «وقفت»: the card says which one it was (the state words of the whole site: src/core/state-word.ts)
  if (state === "fail" || state === "lost" || state === "missed") return { live: { s: "stop", ...(at ? { at } : {}), ...(state === "missed" ? { note: "فاتت" } : state === "lost" ? { note: "انقطعت" } : {}) }, state, cur: zap, zap, claudeHandoff, waitOn: null, lamps };
  return { live: { s: "none" }, state, cur: null, zap: null, claudeHandoff: false, waitOn: null, lamps };
}


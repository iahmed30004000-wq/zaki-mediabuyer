/**
 * DEV-ONLY (the parity harness, `/dev/parity/tasks` and the video). The mockup's seven tasks, its piece kinds, systems, actors and links — read from `mockup-seed.json`, which `scripts/parity-extract-seed.ts` writes from the
 * mockup's own data.js — as the adapter's OUTPUT (`TasksMapped`, what `mapTasks` hands the tasks screen): the cards need no network, no database and no clock. The doer of each piece is worked out by the mockup's own rule
 * (app.js:34–51 `target` · `cands` · `best` · `whoOf`), ported here as it is; tests/parity-harness.test.ts checks it against what the mockup's office says («الموقع: جاهز، عليه 28 قطعة»…).
 */
import type { Lamp } from "@/core/run-state";
import type { WordState } from "@/core/state-word";
import type { TasksMapped } from "../tasks/types";
import { trigText } from "../tasks/trig";
import type { Actor, ActorMap, FamMap, KindMap, LinkMap, Live, NextMap, Piece, SysMap, Task } from "../types";
import seed from "./mockup-seed.json";

type Seed = typeof seed;
const S = seed.S as unknown as SysMap;
const T = seed.T as unknown as KindMap;
const FAM = seed.FAM as unknown as FamMap;
const SUG = seed.SUG as unknown as NextMap;
const LK = seed.LK0 as unknown as LinkMap;
const TASKS = seed.tasks as unknown as Task[];

/** app.js:15–18 `charFix`: three of the actors have a picture (the site's own under /world/chars). */
const IMG: Record<string, string> = { claude: "/world/chars/claude.webp", muse: "/world/chars/muse.webp", grok: "/world/chars/grok.webp" };
export const FIXTURE_ACTORS: ActorMap = Object.fromEntries(Object.entries(seed.A0 as unknown as ActorMap).map(([k, a]) => [k, { ...a, ...(IMG[k] ? { img: IMG[k] } : {}) } as Actor]));

// ───────────── who carries a piece out (app.js:34–51) ─────────────
const target = (p: Piece): string | null => (p.k === "approve" ? "ahmad" : T[p.k]?.f === "ppl" ? (FIXTURE_ACTORS[p.v.to ?? ""] ? p.v.to! : null) : null);
function best(p: Piece): string | null {
  const t = T[p.k]!;
  const c: { k: string; st: string }[] = [];
  for (const [k, a] of Object.entries(FIXTURE_ACTORS)) {
    if (a.k === "person") continue;
    let st = "ok";
    if (t.sv) {
      const l = LK[k]?.[p.v.sys ?? ""];
      st = l ? l[0] : "none";
    } else if (t.f === "ai") {
      if (!a.ai) st = "none";
    } else if (k !== "site") st = "none";
    if (a.off) st = "off";
    c.push({ k, st });
  }
  for (const lv of ["ok", "warn", "bad"]) {
    const l = c.filter((x) => x.st === lv);
    if (!l.length) continue;
    for (const k of ["site", "muse", "claude"]) if (l.some((x) => x.k === k)) return k;
    return l[0]!.k;
  }
  return null;
}
/** `whoOf(p)`: the doer the owner named, else the best one; a person for the pieces that hand work to a person. */
export const whoOf = (p: Piece): string | null => target(p) ?? (p.who && FIXTURE_ACTORS[p.who] ? p.who : best(p));

/** What the run of a card says about it, by step (`live.ts`): the lamp of every piece, the word state, the piece it is on, the one that sparks. */
export interface CardState {
  live: Live;
  state: WordState | null;
  lamps: Lamp[];
  cur: number | null;
  zap: number | null;
  claudeHandoff: boolean;
  waitOn: string | null;
}

/** The state each of the mockup's seven tasks is in at load (data.js `seedTasks` · `live`). */
function seedState(t: Task): CardState {
  const lv = t.live ?? { s: "none" as const };
  const lamps = (i: number): Lamp[] => t.p.map((_, j) => (j < i ? "done" : j === i ? (lv.s === "wait" ? "wait" : "run") : "off"));
  if (lv.s === "run") return { live: lv, state: "run", lamps: lamps(lv.i), cur: lv.i, zap: null, claudeHandoff: false, waitOn: null };
  if (lv.s === "wait") {
    const p = t.p[lv.i]!;
    const who = whoOf(p);
    return { live: lv, state: p.k === "approve" ? "approval" : "stuck", lamps: lamps(lv.i), cur: lv.i, zap: null, claudeHandoff: false, waitOn: who === "ahmad" ? "owner" : who };
  }
  const done: Lamp[] = t.p.map(() => (lv.s === "ok" ? "done" : "off"));
  return { live: lv, state: lv.s === "ok" ? "done" : lv.s === "stop" ? "fail" : null, lamps: done, cur: null, zap: null, claudeHandoff: false, waitOn: null };
}

/** The tasks screen's data as `mapTasks` would hand it; `states` replaces the live state of some cards (the video moves one). */
export function fixtureTasks(states: Record<string, CardState> = {}): TasksMapped {
  const tasks: Task[] = TASKS.map((t) => {
    const st = states[t.id];
    return st ? { ...t, live: st.live } : t;
  });
  const extra: TasksMapped["extra"] = {};
  tasks.forEach((t, i) => {
    const st = states[t.id] ?? seedState(t);
    const avs: string[] = [];
    for (const p of t.p) {
      const k = whoOf(p);
      if (k && FIXTURE_ACTORS[k] && !avs.includes(k)) avs.push(k);
    }
    extra[t.id] = {
      key: t.id,
      number: i + 1,
      href: `/tasks/${t.id}`,
      trigText: trigText(t.trig),
      trigKnown: true,
      trig: t.trig,
      avs: avs.slice(0, 5),
      lamps: st.lamps,
      runId: st.state ? `run-${t.id}` : null,
      state: st.state,
      cur: st.cur,
      zap: st.zap,
      claudeHandoff: st.claudeHandoff,
      waitOn: st.waitOn,
      at: null,
      on: t.on,
      recipe: false,
      sheetMissing: null, gaps: 0,
    };
  });
  return { tasks, A: FIXTURE_ACTORS, L: LK, S, T, FAM, SUG, extra };
}

export const FIXTURE_TASK_SEED: Pick<Seed, "tasks" | "FORD"> = { tasks: seed.tasks, FORD: seed.FORD };

/** The video's card: «جولة الليل للحملات» (t3, seven pieces). Step 0…7: it runs piece by piece; at the fourth Claude takes the piece over (the card jolts, «انقطعت · Claude استلم»); then it finishes the lap. */
export const VIDEO_TASK = "t3";
export const TASK_STEPS = 8;
export function videoCardAt(n: number): CardState {
  const t = TASKS.find((x) => x.id === VIDEO_TASK)!;
  const lampsAt = (i: number, failed = false): Lamp[] => t.p.map((_, j) => (j < i ? "done" : j === i ? (failed ? "fail" : "run") : "off"));
  if (n <= 2) return { live: { s: "run", i: n }, state: "run", lamps: lampsAt(n), cur: n, zap: null, claudeHandoff: false, waitOn: null };
  if (n === 3) return { live: { s: "stop", at: "03:30" }, state: "fail", lamps: lampsAt(3, true), cur: 3, zap: 3, claudeHandoff: true, waitOn: null };
  if (n < TASK_STEPS - 1) return { live: { s: "run", i: n }, state: "run", lamps: lampsAt(n), cur: n, zap: null, claudeHandoff: false, waitOn: null };
  return { live: { s: "ok", at: "03:31" }, state: "done", lamps: t.p.map((): Lamp => "done"), cur: null, zap: null, claudeHandoff: false, waitOn: null };
}

/**
 * LANE P3-tasks — the TASKS adapter (docs/lego/PARITY_LANES.md). Owned by the lane `P3-tasks`; the lead owns `adapter.ts` (the barrel).
 *
 * `mapTasks(input)` turns the site's jobs, runs and pieces catalog into the mockup's tasks data (`LegoTasks`, src/lego/types.ts): the task cards `tasks` (data.js:160), the actors `A` and links `L` the
 * «مين بينفّذ» figure needs (app.js:42 `cands`), the systems `S`, the piece kinds `T` (data.js:94), the families `FAM` (data.js:2) and the suggestions `SUG` (data.js:143).
 *
 * INPUT (the site's existing models, nothing new):
 *  - `jobs: ViewJob[]` + `runs: ViewRun[]` (src/core/tasks-view.ts; read by `readJobs()` / `loadJobPage()` in src/lib/tasks-view.ts): the graph (`WfGraph`: nodes with `piece`, `slots`, `otherwise`, `executor`, `assignee`, `disabled`), `scheduleText`, `enabled`.
 *  - `now: NowData` (`buildNow`): `NowCard.state` / `steps` for the live state of a job.
 *  - `names: Names` (key → name of the actors); `actors: DirEntry[]` (src/core/directory.ts); `reach: ActorReach` rows (as in `OfficeReach`, src/core/office.ts); `systems: { key, name, icon, capabilities }[]`.
 *  - the catalog is STATIC: `PIECES`, `TRIGGERS`, `FAMILIES`, `NEXT`, `STARTER_SYSTEMS` (src/core/pieces.ts) — no database.
 *
 * MAPPING PLAN
 *  - `Task` ← `ViewJob`: `id` = `key`; `n` = `name`; `ic` = the job's icon NAME (Phosphor; a lucide → Phosphor map lives in src/lego/tasks/); `on` = `enabled`; `trig` ← `schedule` / `kind` (`daily|days|every|once|event|manual`,
 *    `times`, `days` as 0 = سبت …, `every`, `from`, `to`, `date`, `ev`) through `parseSchedule`-style helpers of src/core/jobs.ts — a field the job does not carry stays at the mockup's default of `mkTrig` (data.js:152) ONLY for the form, never shown as fact.
 *  - `Task.live` ← the latest live run of the job (`ViewRun.status` + `nodeStates` through `stateOfRun`/`stripOf` in src/core/tasks-view.ts and `stepLamp` in src/core/run-state.ts): running → `{s:'run', i}`, waiting → `{s:'wait', i}`, ok → `{s:'ok', at}`, failed/lost/missed → `{s:'stop', at}`; no run → `{s:'none'}`. `i` = the index of the step in `stepOrder(graph)`. Never a timer.
 *  - `Piece` ← `WfNode` (`nodeToPiece`, src/core/pieces.ts): `id` = `node.id`; `k` = `piece` key; `v` = `slots` (`sys`, `what`, `to`, `c`, `m`, `vs`… — the slot keys of PIECES, which the lane maps onto the mockup's slot keys per kind); `who` = `assignee` when the node names one; `off: 1` = `disabled`.
 *  - `Kind` (T) ← `PieceDef` (src/core/pieces.ts): `f` = `family`, `ic` = icon (mapped), `v` = `pieceVerb`, `g`/`h` from `pieceBlurb`, `sv` = `cap`, `s` = the sentence template cut into strings and `[slot]` chips (`lineFromTemplate` knows the slots), `sl` from `slots` (`SlotSpec`: options, default, `peopleOnly`, `noOne`), `tl` from `tail`.
 *  - `FAM` ← `FAMILIES` (name/hint); `SUG` ← `NEXT` (the successors of a piece key, `suggestNext`).
 *  - `A` and `L` come from the same rules as the office adapter (src/lego/adapter-office.ts: the lane may import its helpers only through a shared file the lead exports; until then it keeps its own minimal copy under src/lego/tasks/actors.ts).
 *  - `extra` (not in the lead's contract, additive): the REAL state a card moves with — the lamp of each piece, the run it shows, whether a request for Claude is really open (src/lego/tasks/types.ts · live.ts).
 *  - Missing = «—»: never 0, never a guess.
 */
import type { DirEntry } from "@/core/directory";
import { bestActor, type DoerActor } from "@/core/doer";
import { SITE_KEY } from "@/core/job-draft";
import type { OfficeReach } from "@/core/office";
import type { RowDecision } from "@/core/row-decision";
import { isPieceKey } from "@/core/pieces";
import { gapSteps, taskGaps } from "@/core/task-gaps";
import { isLiveRun } from "@/core/run-state";
import { buildDayBoard, jobHref, type NowData, type Names, type ViewJob, type ViewRun } from "@/core/tasks-view";
import { workdayBounds } from "@/core/timeline";
import { eventOfNode } from "@/core/triggers";
import { stepOrder, type WfNode } from "@/core/workflow";
import type { Piece, Task } from "./types";
import { buildActors, buildLinks, doerCtxOf, ensureActor, OWNER_KEY } from "./tasks/actors";
import { buildFam, buildKinds, buildNext, buildSystems, freeKindOf } from "./tasks/catalog";
import { TASK_ICON_DEFAULT, kindIcon } from "./tasks/icons";
import { atWords, liveOfRun, pickRun, type CardLive } from "./tasks/live";
import { startOfJob } from "./tasks/trig";
import type { CardExtra, DayMoment, TasksMapped } from "./tasks/types";

export interface TasksAdapterInput {
  jobs: readonly ViewJob[];
  runs: readonly ViewRun[];
  now: NowData | null;
  names: Names;
  actors: readonly DirEntry[];
  reach: readonly OfficeReach[];
  systems: readonly { key: string; name: string; icon: string; capabilities: readonly string[] }[];
  /** the clock (the words «اليوم» / «بكرا» and the time of a run follow it); default: the real one */
  at?: Date;
  /** the team as the piece catalog knows it (who thinks, the order of the desks): when given it decides who carries a piece out, else the directory does */
  doerActors?: readonly DoerActor[];
  /** v7 · 1-B: the open decision of each task (by its key): a card that waits on the owner carries it with its buttons */
  decisions?: ReadonlyMap<string, RowDecision>;
}

/** The pieces of a job in the order they run (the start piece is not one of them). */
export const nodesOf = (job: Pick<ViewJob, "graph">): WfNode[] => stepOrder({ nodes: [...job.graph.nodes], edges: [...job.graph.edges] }).filter((n) => n.type !== "trigger");

/** A node as the mockup's `Piece` (data.js:153): its kind, its words (`v` = the slots, plus `otherwise`), the doer the owner named, the switch. */
export function pieceOfNode(n: WfNode): Piece {
  const known = n.piece && isPieceKey(n.piece);
  const p: Piece = { id: n.id, k: known ? n.piece! : freeKindOf(n.type), v: known ? { ...(n.slots ?? {}), ...(n.otherwise ? { otherwise: n.otherwise } : {}) } : { text: n.label } };
  if (n.assignee) p.who = n.assignee;
  if (n.disabled) p.off = 1;
  return p;
}

/** Who carries a piece out, by the site's own rule (the owner's choice, else `bestActor`); null = nobody can. */
function doerKey(n: WfNode, ctx: ReturnType<typeof doerCtxOf>, jobAssignee: string | null): string | null {
  const named = n.assignee ? { key: n.assignee, kind: (n.executor === "person" ? "person" : n.assignee === SITE_KEY ? "site" : "agent") as "person" | "site" | "agent" } : null;
  const piece = n.piece && isPieceKey(n.piece) ? n.piece : null;
  if (!piece) return named?.key ?? jobAssignee;
  const pick = bestActor({ key: piece, slots: n.slots }, { ...ctx, jobAssignee }, named);
  const d = pick.doer ?? named;
  return d ? (d.key === "owner" ? OWNER_KEY : d.key) : null;
}

/**
 * The tasks adapter: pure, rows in → the mockup's tasks out. `tasks[i].p` are the pieces, `live` the REAL state of the run the card shows, `extra[id]` the rest of that state (lamps, the piece that sparks). Empty jobs → empty list
 * (the screen says «ما في مهام…»).
 */
export function mapTasks(input: TasksAdapterInput): TasksMapped {
  const at = input.at ?? new Date();
  const A = buildActors(input.actors, input.names);
  const ctx = doerCtxOf(input.actors, input.reach, input.doerActors);
  const cards = new Map((input.now?.lanes ?? []).flatMap((l) => l.cards).map((c) => [c.runId ?? c.id, c]));
  const T = buildKinds();
  const tasks: Task[] = [];
  const extra: Record<string, CardExtra> = {};
  const day = dayMomentsOf(input, at);
  for (const job of input.jobs) {
    const nodes = nodesOf(job);
    const p = nodes.map(pieceOfNode);
    const run = pickRun(job.key, input.runs);
    const open = !!(run && cards.get(run.id)?.claudeHandoff);
    const lv = missedOverride(liveOfRun(nodes, run, at, open, job.graph.edges), job.key, run, day, at);
    const start = startOfJob(job, eventOfNode(job.graph.nodes.find((n) => n.type === "trigger")), at);
    const avs: string[] = [];
    const share = new Map<string, number>();
    for (const n of nodes) {
      const k = doerKey(n, ctx, job.assigneeKey);
      if (!k) continue;
      ensureActor(A, k, input.names, k === OWNER_KEY ? "person" : "bot");
      if (!avs.includes(k)) avs.push(k);
      share.set(k, (share.get(k) ?? 0) + 1);
    }
    // the doer of the most pieces (the first one on a tie: `avs` is in the order the pieces run)
    const doer = avs.reduce<string | null>((best, k) => (best === null || (share.get(k) ?? 0) > (share.get(best) ?? 0) ? k : best), null);
    const first = p[0];
    tasks.push({ id: job.key, n: job.name, ic: first ? (T[first.k]?.ic ?? kindIcon(first.k)) : TASK_ICON_DEFAULT, on: job.enabled, trig: start.trig, live: lv.live, p });
    extra[job.key] = {
      key: job.key,
      number: job.number,
      href: jobHref(job.key),
      trigText: start.text,
      trigKnown: start.known,
      trig: start.trig,
      avs: avs.slice(0, 5),
      lamps: lv.lamps,
      runId: run?.id ?? null,
      state: lv.state,
      cur: lv.cur,
      zap: lv.zap,
      claudeHandoff: lv.claudeHandoff,
      waitOn: lv.waitOn === "owner" ? OWNER_KEY : lv.waitOn === "step" ? (run?.assignee ?? null) : null,
      ...(lv.state === "approval" && input.decisions?.get(job.key) ? { decision: input.decisions.get(job.key)! } : {}),
      at: run ? (run.finishedAt ?? run.startedAt) : null,
      on: job.enabled,
      recipe: !!job.recipe,
      // D209 · أ: a recipe is the site's own fixed steps; any other task is ready only when no step has a gap
      gaps: job.recipe ? 0 : gapSteps(taskGaps(job.graph, { doers: ctx, jobAssignee: job.assigneeKey, names: (k) => input.names[k] ?? k })),
      sheetMissing: job.sheetMissing ?? null,
      doer,
    };
  }
  return { tasks, A, L: buildLinks(input.reach), S: buildSystems(input.systems), T, FAM: buildFam(), SUG: buildNext(), extra, day, nowIso: at.toISOString() };
}

/**
 * «فاتت» on the card: the day board says a task missed its moment (the one rule: src/core/missed-rule.ts), so the card says it too — even when the watchdog has not written a `missed` run for it (a worker that was down) — unless a run that is going,
 * or a newer one, came after that moment. Only the latest missed moment of the day counts, and only when nothing started after it.
 */
export function missedOverride(lv: CardLive, jobKey: string, run: ViewRun | null, day: readonly DayMoment[], at: Date): CardLive {
  if (lv.state === "missed") return lv;
  const last = day.filter((m) => m.jobKey === jobKey && m.state === "missed").sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  if (!last) return lv;
  if (run && (isLiveRun(run.status) || Date.parse(run.startedAt) >= Date.parse(last.at))) return lv;
  const when = atWords(last.at, at);
  return { ...lv, live: { s: "stop", ...(when ? { at: when } : {}), note: "فاتت" }, state: "missed", cur: null, zap: null, claudeHandoff: false, waitOn: null };
}

/**
 * The moments of today (the working day, 06:00 → 06:00 Amman) — the SAME board the old «جدول اليوم» drew (`buildDayBoard`: the slots of every enabled job matched with the runs that answered them, a manual run as a moment of its own),
 * with the word of each one. Only what the jobs and the runs of the page already say; a job with no schedule and no run today has no moment.
 */
export function dayMomentsOf(input: Pick<TasksAdapterInput, "jobs" | "runs" | "names">, at: Date): DayMoment[] {
  const board = buildDayBoard({ jobs: input.jobs, runs: input.runs, bounds: workdayBounds(at), now: at, names: input.names });
  return board.rows.map((r) => ({ id: r.id, at: r.at, time: r.time, jobKey: r.jobKey, state: r.state, line: r.line, runId: r.runId }));
}



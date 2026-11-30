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
 *  - `A` and `L` come from the same rules as the office adapter (src/lego/adapter-office.ts: the lane may import its helpers only through a shared file the lead exports; until then it keeps its own minimal copy under src/lego/tasks/).
 *  - Missing = «—»: never 0, never a guess.
 */
import type { DirEntry } from "@/core/directory";
import type { OfficeReach } from "@/core/office";
import type { NowData, Names, ViewJob, ViewRun } from "@/core/tasks-view";
import type { LegoTasks } from "./types";

export interface TasksAdapterInput {
  jobs: readonly ViewJob[];
  runs: readonly ViewRun[];
  now: NowData | null;
  names: Names;
  actors: readonly DirEntry[];
  reach: readonly OfficeReach[];
  systems: readonly { key: string; name: string; icon: string; capabilities: readonly string[] }[];
}

/** STUB (the lane fills it): no tasks, an empty catalog. */
export function mapTasks(_input: TasksAdapterInput): LegoTasks {
  return { tasks: [], A: {}, L: {}, S: {}, T: {}, FAM: { get: empty, proc: empty, ai: empty, flow: empty, ppl: empty, out: empty }, SUG: {} };
}

const empty = { n: "", ic: "", d: "" };

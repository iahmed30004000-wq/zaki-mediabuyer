/**
 * LANE P3-office — the OFFICE adapter (docs/lego/PARITY_LANES.md). Owned by the lane `P3-office`; the lead owns `adapter.ts` (the barrel).
 *
 * `mapOffice(input)` turns the site's office view models into the mockup's office data (`LegoOffice`, src/lego/types.ts): the actors `A` (data.js:41), their links `L` (data.js:77),
 * the state of every desk `desks[key]` (app.js:106 `deskSt`), the approvals waiting for the owner `asks` (app.js:116 `askH`) and the systems `S` (data.js:12).
 *
 * INPUT (the site's existing models, nothing new):
 *  - `office: OfficeView` (src/core/office.ts, `loadOffice()` in src/server/office.ts): `rooms[].desks[]: DeskView` and `deciding`.
 *  - `world: WorldSnapshot | null` (src/core/world.ts, `loadWorld`/`GET /api/world`): `desks[]: WorldDeskView` (preset, avatarUrl, logoUrl, fem, off, at, blocked, line, icon) and `systems[]: WorldSystemView`.
 *  - `approvals`: the open approvals (`OfficeApproval[]`, src/core/office.ts) with the job they belong to — for `asks`.
 *
 * MAPPING PLAN
 *  - `Actor` ← `DeskView` + `WorldDeskView`: `n` = `name`; `k` = `kind === "agent" ? "bot" : "person"` (the owner is a `person` with `boss: 1`); `c` = the desk's colour (the tone `1…6` → the mockup's actor colours, or
 *    `Actor.look.color` when the owner set one); `r` = a one-line role (`team` label for people, the preset's one line for agents); `ai: 1` when the actor `thinks` (`OfficeActor.thinks`); `fem: 1` from `WorldDeskView.fem`; `off` =
 *    the reason line when `state === "off"` or `inactive`; `ch` = the person's channel word; `img` = `avatarUrl` (never invented); `x: 1` for an actor the owner added (not a preset).
 *  - `LinkMap` ← `DeskView.reach[]` (`DeskReach`: `system`, `state ok|limited|cut`, `note`): `limited` → `warn`, `cut` → `bad`, `ok` → `ok`; `way` word from `ActorReach.way` (REACH_WAYS in src/core/pieces.ts): tools → «ربط مباشر», push → «الموقع بيبعتله», browser → «من متصفحه»; `note` = `DeskReach.note`.
 *  - `DeskSt` ← `DeskView.state`: working → `work` (`l` = `work.sentence`), waiting → `wait`, cut → `bad` («مقطوع عن …» from `cutFrom[0].name`), off → `off`, ready → `idle`; `t`/`p` are not Task/Piece objects on the site: a lane that needs them gets `work.jobKey` / `work.nodeId`.
 *  - `S` ← `WorldSystemView[]`: `n` = `name`, `ic` = the icon NAME of the sprite (the lane keeps a lucide → Phosphor map in src/lego/office/); `ob` comes from the pieces catalog (`STARTER_SYSTEMS` / the systems table), only when a sheet needs it.
 *  - `asks` ← `approvals`: `{ taskId: workflowKey, taskName, w: title }`.
 *  - Missing = `undefined` / «—»: never 0, never a guess (CLAUDE.md).
 * The mockup's simulated timers (the characters that walk by themselves) are NOT ported: motion reads `WorldSnapshot.events` (src/core/world-state.ts).
 */
import type { OfficeApproval, OfficeView } from "@/core/office";
import type { WorldSnapshot } from "@/core/world";
import type { LegoOffice } from "./types";

export interface OfficeAdapterInput {
  office: OfficeView;
  world: WorldSnapshot | null;
  approvals: readonly OfficeApproval[];
}

/** STUB (the lane fills it): the empty office. */
export function mapOffice(input: OfficeAdapterInput): LegoOffice {
  return { A: {}, L: {}, desks: {}, asks: [], S: {}, at: input.office.at };
}

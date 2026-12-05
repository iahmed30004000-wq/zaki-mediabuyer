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
import type { OfficeApproval, DeskView, OfficeView } from "@/core/office";
import { teamLabel } from "@/core/directory";
import { ACTOR_PRESETS } from "@/core/pieces";
import type { InboxItem } from "@/core/inbox";
import type { WorldSnapshot } from "@/core/world";
import { pieceIcon, systemIcon } from "./office/icons";
import type { Actor, ActorMap, DeskSt, DeskStKey, LegoOffice, Link, LinkMap, LinkState, SysMap } from "./types";

export interface OfficeAdapterInput {
  office: OfficeView;
  world: WorldSnapshot | null;
  approvals: readonly OfficeApproval[];
  /** the decisions that wait for the owner (the site's own `InboxItem`s): when given they are the asks, else the open approvals are */
  decisions?: readonly InboxItem[];
}

/** What `mapOffice` hands the office screen: the mockup's `LegoOffice` plus what the station, the counters and the rooms of `officeV2` read (all derived from the same real state). */
export interface LegoOfficeData extends LegoOffice {
  /** the order of the rooms: the owner's own desk (`مكتبك`), the agents (`الوكلاء`), the people (`الفريق`) */
  order: { boss: string | null; bots: string[]; people: string[] };
  /** the three counters (`o2c`): working · waiting · cut off */
  counters: { work: number; wait: number; bad: number };
  /** the sprite icon of the piece a desk is on right now (null = none) */
  icon: Record<string, string | null>;
  /** the job a desk is on right now */
  job: Record<string, { key: string; name: string } | null>;
  /** a desk with a cut link that is not drawn «bad» (it works, the plug shows beside the name: mockup `dk-b` / `plug`) */
  plug: Record<string, boolean>;
  total: number;
  big: boolean;
}

/** The colours of the mockup's actors, by the site's tone 1…6 (a desk keeps one colour for ever: it comes from his key). */
export const TONE_COLOR: readonly string[] = ["#FF9A52", "#35C9A8", "#FF7A8A", "#7AA7FF", "#F58FB9", "#B79BFF"];
const BOSS_COLOR = "#FFC533";
const OFF_COLOR = "#9AA1B8";

const STATE: Record<DeskView["state"], DeskStKey> = { working: "work", waiting: "wait", cut: "bad", ready: "idle", off: "idle" };
const LINK: Record<"ok" | "limited" | "cut", LinkState> = { ok: "ok", limited: "warn", cut: "bad" };

/** The one line of what an agent is, in the owner's words: from the desk he was made from (a preset says whether he thinks). */
function roleOf(d: DeskView, preset: string | null): string | undefined {
  if (d.kind === "owner") return "القرار والموافقات";
  if (d.kind === "person") return d.team ? teamLabel(d.team) : undefined;
  const p = ACTOR_PRESETS.find((x) => x.key === preset);
  return p ? (p.thinks ? "بيفهم ويكتب" : "بينفّذ بس") : undefined;
}

/** The office the mockup draws, from what the site saw. PURE. */
export function mapOffice(input: OfficeAdapterInput): LegoOfficeData {
  const { office, world } = input;
  const all = office.rooms.flatMap((r) => r.desks);
  const wd = new Map((world?.desks ?? []).map((d) => [d.key, d]));
  const A: ActorMap = {};
  const L: LinkMap = {};
  const desks: Record<string, DeskSt> = {};
  const icon: Record<string, string | null> = {};
  const job: Record<string, { key: string; name: string } | null> = {};
  const plug: Record<string, boolean> = {};
  const S: SysMap = {};
  for (const s of world?.systems ?? []) S[s.key] = { n: s.name, ic: systemIcon(s.icon), ob: {} };

  for (const d of all) {
    const w = wd.get(d.key);
    const preset = w?.preset ?? null;
    const role = roleOf(d, preset);
    const a: Actor = { n: d.name, k: d.kind === "agent" ? "bot" : "person", c: d.kind === "owner" ? BOSS_COLOR : d.inactive ? OFF_COLOR : (d.color ?? TONE_COLOR[(d.tone - 1) % TONE_COLOR.length] ?? OFF_COLOR) };
    if (role) a.r = role;
    if (d.kind === "agent" && ACTOR_PRESETS.find((p) => p.key === preset)?.thinks) a.ai = 1;
    if (w?.fem) a.fem = 1;
    if (d.kind === "owner") a.boss = 1;
    if (d.inactive) a.off = d.line;
    if (w?.avatarUrl) a.img = w.avatarUrl;
    A[d.key] = a;

    const links: Record<string, Link> = {};
    for (const r of d.reach) {
      links[r.system] = [LINK[r.state], "", ...(r.note ? [r.note] : [])] as Link;
      if (!S[r.system]) S[r.system] = { n: r.name, ic: "plugs-connected", ob: {} };
    }
    if (d.kind === "agent") L[d.key] = links;

    const s = d.inactive ? "off" : STATE[d.state];
    // a decision of his that waits for the owner is said beside the work he is on (the counter «ناطرين» counts it too)
    desks[d.key] = { s, l: s === "work" && d.pending ? `${d.line} · وعنده قرار ناطر` : d.line };
    icon[d.key] = d.work && (s === "work" || s === "wait") ? pieceIcon(d.work.icon) : null;
    job[d.key] = d.work ? { key: d.work.jobKey, name: d.work.jobName } : null;
    plug[d.key] = d.cut && !d.inactive && d.kind === "agent" && s !== "bad";
  }

  const boss = all.find((d) => d.kind === "owner")?.key ?? null;
  const agents = office.rooms.filter((r) => r.kind === "agents").flatMap((r) => r.desks.map((d) => d.key));
  const people = office.rooms.filter((r) => r.kind === "team").flatMap((r) => r.desks.map((d) => d.key)).filter((k) => k !== boss);

  const asks = input.decisions
    ? input.decisions.map((i) => ({ taskId: i.id, taskName: i.from?.label ?? "", w: i.title }))
    : input.approvals.map((a) => ({ taskId: a.workflowKey ?? a.id, taskName: all.flatMap((d) => d.carries).find((c) => c.key === a.workflowKey)?.name ?? "", w: a.title }));

  return {
    A,
    L,
    desks,
    asks,
    S,
    at: office.at,
    order: { boss, bots: agents, people },
    counters: { work: office.counters.working, wait: office.counters.waiting, bad: office.counters.cut },
    icon,
    job,
    plug,
    total: office.total,
    big: office.big,
  };
}

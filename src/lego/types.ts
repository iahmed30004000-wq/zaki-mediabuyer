/**
 * LEGO PARITY · THE MOCKUP'S DATA SHAPE, as TypeScript (D113).
 *
 * The owner approved the mockup (docs/lego/world-pack/mockup). Every screen the PARITY lanes port reads THESE shapes and nothing else: the adapter
 * (src/lego/adapter*.ts) maps the site's database / view models to them, so the markup of a screen can be copied from the mockup with the same field names
 * (`t.n`, `p.v.sys`, `a.fem`, `r.seg`…). Short names are the mockup's own — do not "improve" them.
 *
 * Every field says where it is born: `data.js:N` / `app.js:N` / `art.js:N` / `scene2.js:N` are lines of docs/lego/world-pack/mockup/src/. A field marked
 * «mockup-only» is simulated there (timers, localStorage) and comes from REAL state on the site (see the lane's adapter header).
 */

// ───────────────────────────── families, systems, pieces ─────────────────────────────

/** The six families of pieces (data.js:10 `FORD`): get · proc · ai · flow · ppl · out. */
export type FamKey = "get" | "proc" | "ai" | "flow" | "ppl" | "out";

/** A family (data.js:2 `FAM`): `n` the Arabic verb word, `ic` its icon, `d` the one line under the tray's tabs. */
export interface Fam {
  /** «جيب» */
  n: string;
  /** Phosphor icon name (a key of the sprite) */
  ic: string;
  d: string;
}
export type FamMap = Record<FamKey, Fam>;

/** What a system can do (the keys of `S[x].ob`, data.js:12): the `sv` of a piece names one of these. */
export type Service = "read" | "search" | "watch" | "post" | "msg" | "card" | "act" | "upload" | "save" | "rows" | "publish" | "image" | "voice" | "video";

/** A system (data.js:12 `S`, keyed `oms`, `ws`, `meta`…): `n` its name, `ic` its icon, `ob` the objects it offers per service (what the second chip of a piece lists). */
export interface Sys {
  n: string;
  ic: string;
  ob: Partial<Record<Service, string[]>>;
}
export type SysMap = Record<string, Sys>;

/** One of the chip sentence parts of a piece (data.js:94 `T[k].s`): a plain string, or `[slotKey]` = a chip. */
export type SentencePart = string | [slot: string];

/** A choice slot (data.js:89 `P(q,o,d)`): `q` the sheet's question, `o` the options, `d` the default, `c:1` = the owner may type his own. */
export interface PickSlot {
  q: string;
  o: string[];
  d: string;
  c: 1;
}
/** An actor slot (data.js:90 `W(q,grp,d,none)`): `who` is the group the sheet lists (`all` | `people`), `d` the default actor key, `none:1` = «بلا» is allowed. */
export interface WhoSlot {
  q: string;
  who: "all" | "people";
  d: string;
  none?: 1;
}
export type SlotDef = PickSlot | WhoSlot;

/** A piece kind of the catalog (data.js:94 `T`, keyed `read`, `search`, `dedupe`… 43 kinds). */
export interface Kind {
  /** family */
  f: FamKey;
  /** Phosphor icon */
  ic: string;
  /** the imperative verb that starts the sentence («اقرا») */
  v: string;
  /** what the piece is written as on the desk («يقرا») */
  g: string;
  /** one short explanation under the name in the tray */
  h: string;
  /** which service of a system it uses (`S[sys].ob[sv]`); absent = it needs no system */
  sv?: Service;
  /** the sentence: strings and `[slot]` chips */
  s: SentencePart[];
  /** the small second line («وإذا رفضت: …») */
  tl?: SentencePart[];
  /** the question of the `sys` / `what` chips of a piece that has a service */
  q?: { what?: string; sys?: string };
  /** the defaults of `sys` / `what` / any slot */
  d?: Record<string, string>;
  /** the other slots of the sentence */
  sl?: Record<string, SlotDef>;
}
export type KindKey = string;
export type KindMap = Record<KindKey, Kind>;

/** «شو بعدها؟» (data.js:143 `SUG`): the three kinds offered after a kind (`_` = a task that is still empty). */
export type NextMap = Record<string, KindKey[]>;

// ───────────────────────────── actors and what they reach ─────────────────────────────

/** An actor (data.js:41 `A0`, keyed `site`, `claude`, `muse`, `ahmad`…; `AX` data.js:62 are the ones a new desk can be made from). */
export interface Actor {
  /** name */
  n: string;
  /** `bot` (the site, an AI, n8n) or `person` */
  k: "bot" | "person";
  /** the desk's colour, `#RRGGBB` (the character and the sign take it) */
  c: string;
  /** one line: what he does */
  r?: string;
  /** a model: it can do the pieces of family `ai` */
  ai?: 1;
  /** a woman or a girl: `G(a,'عنده','عندها')` picks the word, the 3D model follows (app.js:7) */
  fem?: 1;
  /** the owner (the crown on his head; `approve` pieces go to him) */
  boss?: 1;
  /** switched off, with the reason as one line («موقوف من 23/11») */
  off?: string;
  /** a person's channel («تيليجرام» · «الورك سبيس») */
  ch?: string;
  /** an office the owner added (it can be deleted: `adel`) */
  x?: 1;
  /** the character picture (a path under chars/ in the mockup: a preset or his own upload); the site's `avatarUrl` (app.js:17 `charFix`). Absent = the drawn robot / person (art.js:5) */
  img?: string;
}
export type ActorMap = Record<string, Actor>;

/** The state of one link (data.js:76 `LK0`): `ok` · `warn` (works, with a caveat) · `bad` (cut). */
export type LinkState = "ok" | "warn" | "bad";
/** `[state, the way in plain words, a note]` — `['ok','ربط مباشر']`, `['bad','من متصفحه','الجلسة طالعة، بدها تسجيل دخول منك']`. */
export type Link = [state: LinkState, way: string, note?: string];
/** actor key → system key → link (data.js:77 `LK0`; app.js:15 `ST.L`). A system that is not a key = he does not reach it («ما بيوصل لـ…»). */
export type LinkMap = Record<string, Record<string, Link>>;

/** One candidate to do a piece (app.js:42 `cands`): `st` is the link state, `none` (no link) or `off`. */
export interface Cand {
  k: string;
  st: LinkState | "none" | "off";
  note: string;
  via: string;
}

// ───────────────────────────── tasks ─────────────────────────────

/** A piece on a task (data.js:153 `mkP`; app.js:26 `slotDef`): `k` its kind, `v` the values of its slots (`sys`, `what`, `to`, `c`, `m`, `vs`…), `who` = a named doer. */
export interface Piece {
  id: string;
  k: KindKey;
  v: Record<string, string>;
  /** the actor the owner named for this piece; absent = `best(p)` chooses (app.js:50) */
  who?: string;
  /** the piece is switched off («طفّيها», app.js:187 `poff`): the run skips it (app.js:263) */
  off?: 1;
}

/** The six «إيمتى» kinds (data.js:146 `TRK`). */
export type TrigKind = "daily" | "days" | "every" | "once" | "event" | "manual";
/** When a task starts (data.js:152 `mkTrig`). Days are 0=سبت … 6=جمعة (`DAYS`, data.js:145). */
export interface Trig {
  k: TrigKind;
  days: number[];
  times: string[];
  every: string;
  from: string;
  to: string;
  date: string;
  ev: string;
}

/** A task's live state (data.js:160 `seedTasks`; app.js:154 `liveH`): `run` and `wait` carry the piece index `i`; `ok` / `stop` carry the time `at`. mockup-only timers (app.js:455) are replaced by the real run. */
export type Live =
  | { s: "none" }
  | { s: "run"; i: number; at?: string; note?: string }
  | { s: "wait"; i: number; at?: string; note?: string }
  | { s: "ok"; at?: string; note?: string }
  | { s: "stop"; at?: string; note?: string };

/** A task (data.js:160 `seedTasks`): `n` name, `ic` icon, `on` switched on, `trig` when, `live` now, `p` the pieces in order. */
export interface Task {
  id: string;
  n: string;
  ic: string;
  on: boolean;
  trig: Trig;
  live?: Live;
  p: Piece[];
}

/** A template (data.js:186 `TPL`): a starting shape with `c` how many of the owner's tasks look like it; `mk(B)` builds its pieces with the piece builder `B`. */
export interface Template {
  n: string;
  ic: string;
  c: number;
  trig: Partial<Trig>;
  mk: (B: PieceBuilder) => Piece[];
}
/** `mkP(k, values, who)` (data.js:153). */
export type PieceBuilder = (k: KindKey, v?: Record<string, string> | null, who?: string) => Piece;

/** The icon-motion class of an icon (app.js:160 `ICA`: icon name → motion name) and the markup it adds (app.js:162 `fxH`); `axOf(ic, on)` (app.js:163) returns `{ c: ' ax ax-NAME', h }`. */
export type IconMotionMap = Record<string, string>;
export interface IconMotion {
  /** the classes to add to the icon's box: `' ax ax-click'` or `''` */
  c: string;
  /** the icon markup plus its `.fx` helper */
  h: string;
}

/** What a piece shows after it ran (app.js:265 `R.res[p.id]`): `stop` = the doer could not (Claude finished it), `rules` the rules that touched it, `t` the result line. */
export interface RunRes {
  stop?: string;
  rules?: string[];
  t?: string;
}
/** `UI.run` (app.js:263 `runTask`): the builder's try-run. `i` the piece it is on (-1 before it starts / after it ends), `res` the result per piece id, `ask` the piece waiting for the owner, `end` how it ended. REAL on the site: the run of the job (src/core/run-state.ts), never a timer. */
export interface RunUi {
  i: number;
  res: Record<string, RunRes>;
  n: number;
  done: boolean;
  ask: { p: string } | null;
  end?: "ok" | "stop";
}

// ───────────────────────────── rules ─────────────────────────────

/** The colour of a rule shape (data.js:204 `RS[k].col`): `no` = forbidden (red) · `yes` = must (green) · `ask` = needs a word from the owner (gold). */
export type RuleCol = "no" | "yes" | "ask";

/** One chip of a rule sentence (data.js:200 `C(v,o,c)` / `Dp(v,dep)`): `v` the value now, `o` the options, `c:1` = the owner may type his own; `dep` = it depends on the option at that index of the segment before. */
export interface Seg {
  v: string;
  o?: string[];
  c: 0 | 1;
  dep?: number;
}
/** A rule shape (data.js:202 `RS`, keyed `ban`, `banact`, `once`, `halt`, `must`, `mix`, `time`, `appr`, `limit`): `ex` the example line, `mk()` builds its sentence, `then` its default «وإذا انكسرت». */
export interface RuleShape {
  n: string;
  ic: string;
  col: RuleCol;
  ex: string;
  mk: () => Array<string | Seg>;
  then: string;
}
export type RuleShapeMap = Record<string, RuleShape>;

/** A rule (data.js:213 `mkR`): `seg` the sentence (strings and chips), `then` what happens when broken, `scope` = `all` or a task id, `on` the switch. */
export interface Rule {
  id: string;
  kind: string;
  on: boolean;
  seg: Array<string | Seg>;
  then: string;
  scope: string;
  /** mockup-only: the count in «مسكت N اليوم» (app.js:464 `r.hits`); REAL on the site: the rule catches of the run log (src/core/run-rules.ts) */
  hits?: number;
}
/** The values a rule's chips can take (data.js:198 `VAL`: a field word → its values) and the break actions (data.js:199 `THEN`). */
export type RuleValues = Record<string, string[]>;

// ───────────────────────────── goals ─────────────────────────────

/** The period words and their days (data.js:236 `GPER`). */
export type GoalPer = "يومي" | "أسبوعي" | "شهري";
/** A goal (data.js:240 `seedGoals`): `per` the period, `target` the number as text, `unit` what is counted, `on` where, `got` reached so far, `el` days elapsed (0.1…per), `ifb` «وإذا تأخرنا». */
export interface Goal {
  id: string;
  per: GoalPer | string;
  target: string;
  unit: string;
  on: string;
  /** null on the site when the number is not known: the screen writes «—», never 0 */
  got: number | null;
  el: number;
  ifb: string;
}
/** The arithmetic of a goal (app.js:141 `gcalc`) — the site computes it with src/core/goals.ts `readGoal`; the screen reads this shape. */
export interface GoalCalc {
  P: number;
  T: number;
  el: number;
  got: number;
  exp: number;
  pct: number;
  epct: number;
  rate: number;
  need: number;
  st: "done" | "ahead" | "pace" | "behind";
  unit: "بالساعة" | "باليوم";
}
/** «كيف نوصل؟» (data.js:245 `goalPlan`): the tasks that would carry a goal, each as a template. */
export interface GoalPlanItem {
  n: string;
  ic: string;
  trig: Partial<Trig>;
  mk: (B: PieceBuilder) => Piece[];
}

// ───────────────────────────── the office ─────────────────────────────

/** A desk's state (app.js:106 `deskSt`): `work` · `wait` · `bad` (cut) · `idle` · `off`; `l` the one line, `t` / `p` the task and piece he is on. */
export type DeskStKey = "work" | "wait" | "bad" | "idle" | "off";
export interface DeskSt {
  s: DeskStKey;
  l: string;
  t?: Task;
  p?: Piece;
}

// ───────────────────────────── the whole mockup state ─────────────────────────────

/** `ST` (app.js:15 `fresh`, v5): everything the mockup keeps. On the site each part is REAL, read from the database by the adapter; nothing is kept in the browser. */
export interface LegoState {
  v: 5;
  goals: Goal[];
  tasks: Task[];
  rules: Rule[];
  A: ActorMap;
  L: LinkMap;
  hint: boolean;
  seq: number;
  /** a picture the owner chose per actor key (app.js:17 `cimg`) → `Actor.img` */
  cimg?: Record<string, string>;
  /** a logo per system / actor key (app.js:121 `logoBtn`, data URL in the mockup; an address of the site's storage on the site) */
  logo?: Record<string, string>;
  /** the actors the owner deleted (app.js:423 `adel`) */
  gone?: Record<string, 1>;
}

/** `UI` (app.js:13): the screen's own state. `tab` is the bottom bar's place; on the site the route decides it. */
export interface LegoUi {
  tab: "office" | "tasks" | "rules";
  task: string | null;
  sel: string | null;
  rsel: string | null;
  tray: boolean;
  fam: FamKey;
  run: RunUi | null;
  pop: string | null;
  fresh: string | null;
  undo: (() => void) | null;
}

// ───────────────────────────── sheets and pickers ─────────────────────────────

/** An option of the pick sheet (app.js:99 `pickSheet`): `v` value, `l` label, `sub` small line, `ic` icon or `av` an actor to draw (+ `mood`), `dis` disabled, `red` red. */
export interface PickOpt {
  v: string;
  l: string;
  sub?: string;
  ic?: string;
  av?: Actor;
  mood?: "bad" | "work" | "wait" | "";
  dis?: boolean;
  red?: boolean;
}
/** The pick sheet (app.js:99): a title, an optional note, the options, the current value, «أو اكتب غيرها» when `custom`. */
export interface PickSheet {
  title: string;
  note?: string;
  opts: PickOpt[];
  cur?: string;
  custom?: boolean;
  onPick: (v: string) => void;
}
/** The character picker's presets (app.js:118 `CHOPT`): `chars/muse.webp` · `claude` · `grok` · `red` · `girl` · `dot0…dot11` — the site's `ACTOR_PRESETS` / `/world/chars/*.webp`. */
export type CharOption = string;

/** The mood a character is drawn in (art.js:5 `chrIn`, :23 `av`, :25 `deskArt`). */
export type Mood = "" | "work" | "wait" | "bad";

/** A toast (app.js:95): a message and an optional «تراجع». */
export interface Toast {
  m: string;
  undo?: () => void;
}

// ───────────────────────────── what the adapter hands a screen ─────────────────────────────

/** The office screen's data (`mapOffice`, src/lego/adapter-office.ts): the actors, their links, their desk states and the open approvals — everything `vOffice()` → `officeV2()` (app.js:117, scene2.js:68), `deskH` (app.js:114) reads. */
export interface LegoOffice {
  A: ActorMap;
  L: LinkMap;
  desks: Record<string, DeskSt>;
  /** approvals waiting for the owner (app.js:116 `askH`): task id + the piece's text */
  asks: { taskId: string; taskName: string; w: string }[];
  S: SysMap;
  /** the 3D / flat map input stays the site's `WorldSnapshot` (src/core/world.ts) — not re-shaped here */
  at: string;
}

/** The tasks screen's data (`mapTasks`, src/lego/adapter-tasks.ts): the cards of `vTasks()` (app.js:166) and the builder `vBuilder()` (app.js:192). */
export interface LegoTasks {
  tasks: Task[];
  A: ActorMap;
  L: LinkMap;
  S: SysMap;
  T: KindMap;
  FAM: FamMap;
  SUG: NextMap;
}

/** The rules screen's data (`mapRules`, src/lego/adapter-rules.ts): `vRules()` (app.js:280). */
export interface LegoRules {
  rules: Rule[];
  RS: RuleShapeMap;
  VAL: RuleValues;
  THEN: string[];
  tasks: Pick<Task, "id" | "n">[];
}

/** The goals strip (`mapGoals`, src/lego/adapter-rules.ts): `goalH` (app.js:145). */
export interface LegoGoals {
  goals: Goal[];
}

/** The pieces shared by several screens (`mapShared`, src/lego/adapter-shared.ts): the icon-motion map, the character presets, the logos and the system list. */
export interface LegoShared {
  S: SysMap;
  ICA: IconMotionMap;
  CHOPT: CharOption[];
  logo: Record<string, string>;
  cimg: Record<string, string>;
}

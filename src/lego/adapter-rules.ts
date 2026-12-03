/**
 * LANE P3-rules — the RULES and GOALS adapter (docs/lego/PARITY_LANES.md). Owned by the lane `P3-rules`; the lead owns `adapter.ts` (the barrel).
 *
 * `mapRules(input)` → the rules screen (`LegoRules`: app.js:280 `vRules`, the sentences `RS`, `VAL`, `THEN`, data.js:198–234) and `mapGoals(input)` → the goals strip (`LegoGoals`: app.js:145 `goalH`, data.js:236–255).
 *
 * INPUT (the site's existing models, nothing new):
 *  - `rules: RuleView[]` (src/server/sentence-rules.ts, `listSentenceRules()`): `id`, `kind`, `segs: {slot, value}[]`, `then`, `scope`, `enabled`, `order`. Their shapes and sentences are static: `RULE_SHAPES`, `BREAK_ACTIONS` (src/core/pieces.ts), `ruleSegments` / `toneOf` / `shapeOf` (src/core/sentence-rules.ts).
 *  - `jobs`: `{ key, name }[]` for the `scope` picker («على كل المهام» or one task).
 *  - `catches` (optional): the real rule catches of the run log (src/core/rule-catches.ts) for «مسكت N اليوم».
 *  - `goals: GoalView[]` (src/server/goals.ts, `listGoals()`): `name`, `counts`, `unit`, `target`, `period`, `scope`, `ifBehind`, `reading: GoalReading` (src/core/goals.ts: `reached`, `expected`, `neededPerDay`, `perDay`, `state`, `bounds`), `plan`.
 *
 * MAPPING PLAN
 *  - `Rule` ← `RuleView`: `id`; `kind` (same keys: ban · banact · once · halt · must · mix · time · appr · limit); `on` = `enabled`; `then` = the stored «وإذا انكسرت» («—» on the screen when it is not set: the site has a per-kind fallback, the screen does not pretend one); `scope` = `all` or the job key; `seg` = `ruleSegments(kind, segs, then)` cut into plain strings and chips
 *    `Seg {v, o, c}` (`v` = the slot's value, `o` = the slot's `options`, `c` = 1 when the slot is not `closed`); `hits` ← the catches of today, undefined when not known.
 *  - `RuleShape` (RS) ← `RULE_SHAPES`: `n`/`ic` per kind from a small name table in src/lego/rules/ (the site has no Arabic title per kind; the lane writes them from the mockup's `RS[k].n`), `col`: `tone` red → `no`, green → `yes`, gold → `ask`; `ex` = the mockup's example line; `mk()` builds the segments from the shape's sentence; `then` = the mockup's default per kind (`RULE_THEN`, all of them in BREAK_ACTIONS).
 *  - `VAL` ← the options of the `field` slot; `THEN` ← `BREAK_ACTIONS`.
 *  - `Goal` ← `GoalView`: `id` = `key`; `per` = `PERIOD_AR[period]` (يومي · أسبوعي · شهري); `target` = `String(target)`; `unit` = `unit ?? name`; `on` = `scope` word; `got` = `reading.reached` (NULL when not known — the screen writes «—»); `el` = days elapsed (`elapsedDays(bounds, now)`); `ifb` = `IF_BEHIND_AR[ifBehind]`.
 *    The arithmetic of `gcalc` (app.js:141) is the site's `readGoal` (src/core/goals.ts) — the lane reads `GoalReading`, it does not recompute with the mockup's formula.
 *  - Missing = «—»: never 0, never a guess.
 *
 * WHAT THE LANE ADDS (all optional fields on the mockup's shapes, so `types.ts` is untouched): a chip carries its slot, spec and raw value (`SegX`); a rule its stored words (`RuleX`); a goal its key, counts, period, switch and the real reading as `calc` (`GoalRow`). See src/lego/rules/model.ts.
 * The stub's empty answer is kept when there is nothing to map (`mapRules({rules:[], jobs:[]})` is the lead's empty shape): the screen then reads the nine shapes from `ruleShapes()` itself.
 */
import type { GoalView } from "@/server/goals";
import type { RuleView } from "@/server/sentence-rules";
import { BREAK_ACTIONS, RULE_SHAPES, lineFromTemplate, type Line, type PieceContext, type RuleShape as SiteShape, type SlotSpec } from "@/core/pieces";
import { caughtToday } from "@/core/rule-catches";
import { DEFAULT_COUNTRIES, countryName } from "@/core/places";
import { renderRule, parseWindow, valuesOf } from "@/core/sentence-rules";
import { IF_BEHIND_AR, PERIOD_AR, elapsedDays, paceLine, type GoalPeriod, type GoalIfBehind, type GoalState } from "@/core/goals";
import type { RuleCol, RuleShape } from "./types";
import {
  DASH,
  RULE_FALLBACK,
  RULE_NAMES,
  RULE_THEN,
  RULE_VAL,
  fmtN,
  type GoalCalcX,
  type GoalEditing,
  type GoalRow,
  type GoalStX,
  type LegoGoalsX,
  type LegoRulesX,
  type RuleActor,
  type RuleX,
  type SegX,
} from "./rules/model";

export interface RulesAdapterInput {
  rules: readonly RuleView[];
  jobs: readonly { key: string; name: string }[];
  /** today's catches per rule id (src/core/rule-catches.ts), when known */
  catches?: Readonly<Record<string, number>>;
  /** the names behind a rule's words (a person or an agent's key → his name): the site's directory, `pieceContext(catalog)` */
  ctx?: PieceContext;
  /** the people / agents «ممنوع على …» can name */
  actors?: readonly RuleActor[];
}

export interface GoalsAdapterInput {
  goals: readonly GoalView[];
  now: Date;
  /** the viewer may add / change goals (the owner) */
  canEdit?: boolean;
  /** what each chip offers, when the viewer can edit */
  edit?: GoalEditing;
}

/** «وإذا تأخرنا»: the mockup's words (data.js:239 `GIF`; the site's own `IF_BEHIND_AR` says «نبّهني» only). */
const IF_BEHIND_WORDS: Record<GoalIfBehind, string> = { ...IF_BEHIND_AR, notify: "نبّهني بس" };

const COL: Record<string, RuleCol> = { red: "no", green: "yes", gold: "ask" };
const pad = (n: number) => String(n).padStart(2, "0");
const clock = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

/** The words a chip shows: the site's own display, with the two the mockup writes differently («50%» and «بين 14:00 و23:00»). */
function shown(spec: SlotSpec, raw: string | null, display: string): string {
  if (!raw) return display;
  if (spec.key === "percent" && /^\d+$/.test(raw.trim())) return `${raw.trim()}%`;
  if (spec.key === "window") {
    const w = parseWindow(raw);
    if (w) return `بين ${clock(w.from)} و${clock(w.to % 1440)}`;
  }
  return display;
}

/** «تكلفة الطلب أكتر من 5$»: the thing, the way, the number. */
const COND_WORDS = /^(.+?)\s+(أكتر من|أقل من)\s+(.+)$/;

/** A sentence cut into strings and chips (`Seg` + the site's slot). */
function segsOf(line: Line): Array<string | SegX> {
  const out: Array<string | SegX> = [];
  for (const s of line) {
    if (s.t === "text") out.push(s.text);
    else if (s.slot.type === "cond" && COND_WORDS.test(shown(s.slot, s.value, s.display))) {
      // the mockup draws a number test as three words (`C('تكلفة الطلب')` `C('أكتر من')` `C('5$')`, data.js:231): three chips, each opens the same test
      const [, what, op, num] = COND_WORDS.exec(shown(s.slot, s.value, s.display))!;
      [what!, op!, num!].forEach((v, i) => {
        if (i) out.push(" ");
        out.push({ v, c: 1, slot: s.slot.key, spec: s.slot, raw: s.value });
      });
    } else
      out.push({
        v: shown(s.slot, s.value, s.display),
        ...((s.slot.type === "pick" || s.slot.type === "text") && s.slot.options ? { o: [...s.slot.options] } : {}),
        c: s.slot.closed ? 0 : 1,
        slot: s.slot.key,
        spec: s.slot,
        raw: s.value,
      });
  }
  return out;
}

/** «ممنوع {kind} اللي {field} {value}»: the value chip waits for the word before it (mockup `Dp`): its suggestions are those of the chosen field. */
function withDeps(kind: string, seg: Array<string | SegX>): Array<string | SegX> {
  if (kind !== "ban") return seg;
  const field = seg.findIndex((g) => typeof g !== "string" && g.slot === "field");
  const value = seg.findIndex((g) => typeof g !== "string" && g.slot === "value");
  if (field < 0 || value < 0) return seg;
  const f = seg[field] as SegX;
  return seg.map((g, i) => (i === value ? { ...(g as SegX), o: RULE_VAL[f.raw ?? ""] ?? [], dep: field } : g));
}

/** The value a new rule's word starts with: the shape's default, else the first of a closed list of words (the mockup's `mk()` starts every chip with its first word); free words start empty. */
export function startValue(spec: SlotSpec): string | null {
  if (spec.default !== undefined) return spec.default;
  if (spec.type === "pick" && spec.options?.length && !spec.multi) return spec.options[0]!;
  return null;
}

/** The sentence a shape starts as (`mk()`): the starting words in their places, the empty ones «…». */
export function shapeSentence(shape: SiteShape, ctx?: PieceContext, values?: Record<string, string>): Array<string | SegX> {
  const v: Record<string, string> = values ? { ...values } : {};
  if (!values)
    for (const s of shape.slots) {
      const d = startValue(s);
      if (d !== null) v[s.key] = d;
    }
  return withDeps(shape.key, segsOf(lineFromTemplate(shape.sentence, shape.slots, v, ctx)));
}

/** The nine shapes as the mockup's `RS` (data.js:202). */
export function ruleShapes(ctx?: PieceContext): Record<string, RuleShape> {
  return Object.fromEntries(
    RULE_SHAPES.map((s) => {
      const name = RULE_NAMES[s.key] ?? RULE_FALLBACK;
      const shape: RuleShape = {
        n: name.n,
        ic: name.ic,
        col: COL[s.tone] ?? "ask",
        ex: name.ex,
        mk: () => shapeSentence(s, ctx),
        then: RULE_THEN[s.key] ?? BREAK_ACTIONS[0],
      };
      return [s.key, shape] as const;
    }),
  );
}

/** What the mockup's `VAL` says (the words a chip takes after the word before it) — the field words of «ممنوع». */
export const ruleValues = (): Record<string, string[]> => Object.fromEntries(Object.entries(RULE_VAL).map(([k, v]) => [k, [...v]]));

/** One rule of the site as the mockup's `Rule` (data.js:213 `mkR`) with the site's words. */
export function ruleOf(r: RuleView, ctx?: PieceContext, today?: Readonly<Record<string, number>>): RuleX {
  const shape = RULE_SHAPES.find((s) => s.key === r.kind);
  const seg = shape ? withDeps(r.kind, segsOf(lineFromTemplate(shape.sentence, shape.slots, valuesOf(r.segs), ctx))) : [];
  const hits = caughtToday(today as Record<string, number> | undefined, {
    id: r.id,
    key: r.key,
  });
  return {
    id: r.id,
    key: r.key,
    kind: r.kind,
    on: r.enabled,
    seg,
    then: r.then ?? "",
    thenRaw: r.then,
    scope: r.scope,
    segs: r.segs.map((s) => ({ slot: s.slot, value: s.value })),
    text: renderRule(r.kind, r.segs, ctx),
    ...(hits === undefined ? {} : { hits }),
  };
}

export function mapRules(input: RulesAdapterInput): LegoRulesX {
  const { rules, jobs, catches, ctx, actors } = input;
  if (!rules.length && !jobs.length && !actors?.length) return { rules: [], RS: {}, VAL: {}, THEN: [], tasks: [] };
  return {
    rules: rules.map((r) => ruleOf(r, ctx, catches)),
    RS: ruleShapes(ctx),
    VAL: ruleValues(),
    THEN: [...BREAK_ACTIONS],
    tasks: jobs.map((j) => ({ id: j.key, n: j.name })),
    ...(actors?.length ? { actors: actors.map((a) => ({ ...a })) } : {}),
  };
}

// ───────────────────────────── goals ─────────────────────────────

const ST: Record<GoalState, GoalStX> = {
  reached: "done",
  ahead: "ahead",
  pace: "pace",
  behind: "behind",
  unknown: "unknown",
};

/** The scope word of a goal (`on`): «كل المنتجات» or the product's code. */
export const scopeWord = (scope: string): string => {
  if (scope === "all") return "كل المنتجات";
  const c = /^country:([A-Z]{2})$/.exec(scope);
  return c ? `كل ${countryName(c[1]!, DEFAULT_COUNTRIES)}` : scope;
};

function calcOf(g: GoalView, now: Date): GoalCalcX {
  const r = g.reading;
  const el = elapsedDays(r.bounds, now);
  const st = ST[r.state];
  const pct = r.reached === null || !(g.target > 0) ? 0 : Math.min(100, (r.reached / g.target) * 100);
  const epct = r.expected === null || !(g.target > 0) ? 0 : Math.min(100, (r.expected / g.target) * 100);
  // the line: the site's own pace line («لازم 620 باليوم، وإحنا على 540»); a daily goal says what is left of the day, like the mockup
  let line = paceLine(r, g.unit, g.counts);
  if (g.period === "day" && st !== "done" && st !== "unknown" && r.left !== null) line = `باقي ${fmtN(r.left)} لآخر اليوم`;
  // the mockup's own words (app.js:146 `goalH`): the unit is already in the chip above, the numbers are whole, and a goal that is reached says «خلص الهدف قبل وقته»
  if (st === "done") line = "خلص الهدف قبل وقته";
  else if (line && st !== "unknown" && r.neededPerDay !== null && g.period !== "day") line = `لازم ${fmtN(Math.round(r.neededPerDay))} باليوم${r.perDay === null ? "" : `، وإحنا على ${fmtN(Math.round(r.perDay))}`}`;
  if (st === "unknown") line = DASH;
  else if (!line && r.reached !== null) line = `الحالي ${fmtN(r.reached)}`;
  return {
    P: r.bounds.days,
    T: g.target,
    el,
    got: r.reached,
    exp: r.expected,
    pct,
    epct,
    st,
    line,
  };
}

export function goalOf(g: GoalView, now: Date): GoalRow {
  const calc = calcOf(g, now);
  return {
    id: g.key,
    per: PERIOD_AR[g.period as GoalPeriod] ?? "…",
    target: String(g.target),
    unit: g.unit ?? g.name,
    on: scopeWord(g.scope),
    got: g.reading.reached,
    el: calc.el,
    ifb: IF_BEHIND_WORDS[g.ifBehind as GoalIfBehind] ?? "…",
    key: g.key,
    name: g.name,
    counts: g.counts,
    period: g.period,
    scope: g.scope,
    ifBehind: g.ifBehind,
    ifBehindTask: g.ifBehindTask,
    enabled: g.enabled,
    calc,
    source: g.source,
  };
}

export function mapGoals(input: GoalsAdapterInput): LegoGoalsX {
  const out: LegoGoalsX = {
    goals: input.goals.map((g) => goalOf(g, input.now)),
  };
  if (input.canEdit) out.canEdit = true;
  if (input.edit) out.edit = input.edit;
  return out;
}

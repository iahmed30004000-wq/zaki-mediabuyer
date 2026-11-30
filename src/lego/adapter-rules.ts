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
 *  - `Rule` ← `RuleView`: `id`; `kind` (same keys: ban · banact · once · halt · must · mix · time · appr · limit); `on` = `enabled`; `then` = `then ?? shape default`; `scope` = `all` or the job key; `seg` = `ruleSegments(kind, segs, then)` cut into plain strings and chips
 *    `Seg {v, o, c}` (`v` = the slot's value, `o` = the slot's `options`, `c` = 1 when the slot is not `closed`); `hits` ← the catches of today, undefined when not known.
 *  - `RuleShape` (RS) ← `RULE_SHAPES`: `n`/`ic` per kind from a small name table in src/lego/rules/ (the site has no Arabic title per kind; the lane writes them from the mockup's `RS[k].n`), `col`: `tone` red → `no`, green → `yes`, gold → `ask`; `ex` = the mockup's example line; `mk()` builds the segments from the shape's sentence; `then` = the first of BREAK_ACTIONS by kind.
 *  - `VAL` ← the options of the `field` slot; `THEN` ← `BREAK_ACTIONS`.
 *  - `Goal` ← `GoalView`: `id` = `key`; `per` = `PERIOD_AR[period]` (يومي · أسبوعي · شهري); `target` = `String(target)`; `unit` = `unit ?? name`; `on` = `scope` word; `got` = `reading.reached` (NULL when not known — the screen writes «—»); `el` = days elapsed (`elapsedDays(bounds, now)`); `ifb` = `IF_BEHIND_AR[ifBehind]`.
 *    The arithmetic of `gcalc` (app.js:141) is the site's `readGoal` (src/core/goals.ts) — the lane reads `GoalReading`, it does not recompute with the mockup's formula.
 *  - Missing = «—»: never 0, never a guess.
 */
import type { GoalView } from "@/server/goals";
import type { RuleView } from "@/server/sentence-rules";
import type { LegoGoals, LegoRules } from "./types";

export interface RulesAdapterInput {
  rules: readonly RuleView[];
  jobs: readonly { key: string; name: string }[];
  /** today's catches per rule id (src/core/rule-catches.ts), when known */
  catches?: Readonly<Record<string, number>>;
}

export interface GoalsAdapterInput {
  goals: readonly GoalView[];
  now: Date;
}

/** STUB (the lane fills it): no rules. */
export function mapRules(_input: RulesAdapterInput): LegoRules {
  return { rules: [], RS: {}, VAL: {}, THEN: [], tasks: [] };
}

/** STUB (the lane fills it): no goals. */
export function mapGoals(_input: GoalsAdapterInput): LegoGoals {
  return { goals: [] };
}

/**
 * LANE W4-rules-motion — WHEN A RULE REALLY CAUGHT SOMETHING, from the run log. Pure: no database, no clock of its own.
 *
 * What the site stores when a sentence rule stops a step (src/server/run-rules.ts `applyBreach`, `enforceRepeats`): an audit row `run.rule_breach` on the task
 * (`targetId` = the task key; `after` = { node, breach, rule: key-or-id, repeats? }) and, for a piece that was held, skipped, stopped or sent to the owner, the plain line on that piece of the run
 * (`nodeStates[node].note` = «<why> — <what the site did>»). The catch is the audit row; its message is that line when it is still there, else the same words rebuilt from the audit row. Nothing is invented.
 */
import type { RuleCatch, RuleCatchesAnswer } from "./motion";
import { BREACH_WORDS, type Breach } from "./run-rules";

/** The audit action a broken rule writes. */
export const BREACH_ACTION = "run.rule_breach";
/** A catch is news for this long, and no longer. */
export const CATCH_WINDOW_MS = 30 * 60_000;
export const MAX_CATCHES = 20;
/** A catch that happened inside this many ms of the answer plays its move (the screen asks every 5 s, so each one is seen at least twice). */
export const FRESH_MS = 12_000;
/** The audit row and the line on the piece are written in the same breath; this is how far apart they may be before they stop being the same event. */
const SAME_EVENT_MS = 60_000;
/** «ممنوع يتكرر» with the default answer leaves out the repeats and goes on: its own words (src/server/run-rules.ts `enforceRepeats`). */
const REPEAT_SAID = "اتشالت وكمّلنا";

/** The body of `GET /api/rules/catches`: the contract answer plus the site's clock (`now`) and, when it is known, how many each rule caught since midnight (Amman) — `today` is by `RuleCatch.rule` (the rule's key, else its id). */
export interface RuleCatchesLive extends RuleCatchesAnswer {
  now: string;
  today?: Record<string, number>;
}

/** The part of an audit row this reads. */
export interface BreachRow {
  id: string;
  action: string;
  /** the task key */
  targetId: string | null;
  after: unknown;
  createdAt: Date | string;
}
/** The part of a run this reads: its task and the live line of each piece. */
export interface RunLines {
  job: string;
  nodeStates: unknown;
}

const ms = (d: Date | string): number => (d instanceof Date ? d.getTime() : Date.parse(d));
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

interface Parsed {
  id: string;
  rule: string;
  job: string | null;
  node: string | null;
  breach: string | null;
  repeats: number | null;
  atMs: number;
}

function parse(row: BreachRow): Parsed | null {
  if (row.action !== BREACH_ACTION || !isObj(row.after)) return null;
  const rule = row.after.rule;
  const at = ms(row.createdAt);
  if (typeof rule !== "string" || !rule || !Number.isFinite(at)) return null;
  const { node, breach, repeats } = row.after;
  return { id: row.id, rule, job: row.targetId, node: typeof node === "string" ? node : null, breach: typeof breach === "string" ? breach : null, repeats: typeof repeats === "number" && repeats > 0 ? Math.round(repeats) : null, atMs: at };
}

/** The line a breach left on its piece, when it is still the piece's line: the note written at that moment (±1 min) that ends with what the site did about it. */
function lineOf(p: Parsed, runs: readonly RunLines[]): string | null {
  if (!p.job || !p.node || (!p.breach && !p.repeats)) return null;
  const said = p.repeats ? REPEAT_SAID : (BREACH_WORDS as Record<string, string>)[p.breach ?? ""];
  if (!said) return null;
  let best: { note: string; gap: number } | null = null;
  for (const r of runs) {
    if (r.job !== p.job || !isObj(r.nodeStates)) continue;
    const s = r.nodeStates[p.node];
    if (!isObj(s) || typeof s.note !== "string" || typeof s.at !== "string" || !s.note.trim().endsWith(said)) continue;
    const gap = Math.abs(ms(s.at) - p.atMs);
    if (gap <= SAME_EVENT_MS && (!best || gap < best.gap)) best = { note: s.note.trim(), gap };
  }
  return best?.note ?? null;
}

/** The plain line of a catch whose piece line is gone (the piece has moved on): the same words, rebuilt from the audit row. */
function rebuilt(p: Parsed): string {
  const said = p.breach ? (BREACH_WORDS as Record<string, string>)[p.breach as Breach] : undefined;
  if (p.repeats) return `${p.repeats} عنصر اتكرر خلال المدة — ${REPEAT_SAID}`;
  return said ? `القاعدة مسكت شي — ${said}` : "القاعدة مسكت شي";
}

/** The catches of the last 30 minutes, newest first, at most 20: one per breach audit row of a rule, with its real message. */
export function deriveRuleCatches(rows: readonly BreachRow[], runs: readonly RunLines[], nowMs: number): RuleCatch[] {
  const out: (RuleCatch & { atMs: number })[] = [];
  for (const row of rows) {
    const p = parse(row);
    if (!p || p.atMs < nowMs - CATCH_WINDOW_MS || p.atMs > nowMs + 60_000) continue;
    out.push({ id: p.id, rule: p.rule, message: lineOf(p, runs) ?? rebuilt(p), at: new Date(p.atMs).toISOString(), atMs: p.atMs });
  }
  return out
    .sort((a, b) => b.atMs - a.atMs || (a.id < b.id ? 1 : -1))
    .slice(0, MAX_CATCHES)
    .map(({ atMs: _a, ...c }) => {
      void _a;
      return c;
    });
}

/** How many times each rule caught something in these rows (the rows are the ones of today): by `RuleCatch.rule`. */
export function countByRule(rows: readonly BreachRow[], sinceMs: number, nowMs: number): Record<string, number> {
  const n: Record<string, number> = {};
  for (const row of rows) {
    const p = parse(row);
    if (!p || p.atMs < sinceMs || p.atMs > nowMs + 60_000) continue;
    n[p.rule] = (n[p.rule] ?? 0) + 1;
  }
  return n;
}

/** What a rule caught today: its key and its id both name it, and a rule whose key is its id is counted once. `undefined` = not known (never a made-up zero). */
export function caughtToday(today: Record<string, number> | undefined, rule: { id: string; key: string | null }): number | undefined {
  if (!today) return undefined;
  const ids = new Set([rule.id, ...(rule.key ? [rule.key] : [])]);
  let n = 0;
  for (const k of ids) n += today[k] ?? 0;
  return n;
}

/** The catches that belong to a rule (by its key or its id), newest first. */
export const catchesOf = (all: readonly RuleCatch[], rule: { id: string; key: string | null }): RuleCatch[] => all.filter((c) => c.rule === rule.id || (!!rule.key && c.rule === rule.key));

/** «14:05» on the Amman clock, for the ticker line. */
export function catchClock(at: string): string {
  const t = Date.parse(at);
  return Number.isFinite(t) ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(t)) : "";
}

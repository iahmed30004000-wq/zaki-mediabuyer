/**
 * LEGO · L7 — THE RULES AS SENTENCES (docs/lego/SPEC.md, A.7): «ممنوع المحتوى اللي بلده …» · «لازم كل رسالة يكون فيها …» · «الرسائل للفريق بس 10:00-22:00» — the same grammar as a piece: words that change are chips,
 * «وإذا انكسرت» says what happens when the rule is broken, a scope (all tasks or one) and a switch. Pure: the sentence, the check that a rule is sound, the CONFLICT check (a rule that contradicts another is refused and the
 * one it contradicts is named), what an agent reads, and the checks the site can make itself (a time window, a message's shape, a repeat inside a period). The campaign numbers engine (`rules-v2.ts`) is not touched.
 */
import { ammanClock } from "./dates";
import { BREAK_ACTIONS, RULE_SHAPES, lineFromTemplate, lineText, type Line, type PieceContext, type RuleShape, type RuleTone } from "./pieces";
import { ruleSegsRefusal } from "./rule-segs";

export interface RuleSeg {
  slot: string;
  value: string;
}
export interface RuleLike {
  /** the id or key it is known by (named in a conflict) */
  id?: string | null;
  key?: string | null;
  kind: string;
  segs: readonly RuleSeg[];
  then?: string | null;
  /** `all` or the key of one task */
  scope: string;
  enabled: boolean;
}

export const shapeOf = (kind: string): RuleShape | undefined => RULE_SHAPES.find((r) => r.key === kind);
export const toneOf = (kind: string): RuleTone => shapeOf(kind)?.tone ?? "gold";
export const valuesOf = (segs: readonly RuleSeg[]): Record<string, string> => Object.fromEntries(segs.map((s) => [s.slot, s.value]));

/** The sentence of a rule cut into text and chips, with the verb (its first words) apart; `tail` is «وإذا انكسرت: …». */
export function ruleSegments(kind: string, segs: readonly RuleSeg[], then: string | null | undefined, ctx?: PieceContext): { verb: string; main: Line; tail: Line } {
  const shape = shapeOf(kind);
  const main = shape ? lineFromTemplate(shape.sentence, shape.slots, valuesOf(segs), ctx) : [];
  const verb = shape ? (shape.sentence.split("{")[0]!.trim() || "") : "";
  const tail: Line = [{ t: "text", text: "وإذا انكسرت: " }, { t: "slot", slot: { key: "then", type: "pick", label: "وإذا انكسرت؟", options: BREAK_ACTIONS, closed: true }, value: then ?? null, display: then ?? "…" }];
  return { verb, main, tail };
}

/** The whole sentence as plain Arabic (what an agent reads, what a list shows). A word still empty is «…». */
export function renderRule(kind: string, segs: readonly RuleSeg[], ctx?: PieceContext): string {
  const shape = shapeOf(kind);
  return shape ? lineText(lineFromTemplate(shape.sentence, shape.slots, valuesOf(segs), ctx)) : "";
}

// ───────────────────────────── is it sound ─────────────────────────────

const PERIOD_MS: Record<string, number> = { ساعة: 3_600_000, يوم: 86_400_000, أسبوع: 7 * 86_400_000, شهر: 30 * 86_400_000 };

/** «10:00-22:00» · «من 10:00 لـ 22:00» · «من 10 لـ 22» → minutes from midnight; null when it is not a window. An overnight window («22:00-06:00») has `to` < `from`. */
export function parseWindow(raw: string): { from: number; to: number } | null {
  const m = /(\d{1,2})(?::(\d{2}))?\s*(?:-|–|—|إلى|الى|لـ|ل|لحد)\s*(\d{1,2})(?::(\d{2}))?/.exec(raw.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)));
  if (!m) return null;
  const a = Number(m[1]) * 60 + Number(m[2] ?? "0");
  const b = Number(m[3]) * 60 + Number(m[4] ?? "0");
  if (Number(m[1]) > 23 || Number(m[3]) > 24 || Number(m[2] ?? 0) > 59 || Number(m[4] ?? 0) > 59 || a === b) return null;
  return { from: a, to: b };
}

/** What a rule's scope may be: all tasks, one task (its key), or a country (`country:SY`, T10 · D174). */
export const SCOPE_RE = /^(all|country:[A-Z]{2}|[a-z0-9-]{2,60})$/;
/** The sentence a bad scope is refused with: a rule is for ONE country (or «عام», `all`), never two. (T11 · D180) */
export const SCOPE_SENTENCE = "النطاق: «عام» (all) أو مهمة وحدة أو بلد واحد (country:SY). القاعدة اللي بدها تنطبق ببلدين بتنعمل قاعدتين، كل وحدة ببلدها";
export const COUNTRY_SCOPE = /^country:([A-Z]{2})$/;
export const countryScope = (code: string): string => `country:${code.toUpperCase()}`;
/** The country a scope names («SY» for `country:SY`); null for «all» or a task key. */
export const scopeCountry = (scope: string): string | null => COUNTRY_SCOPE.exec(scope)?.[1] ?? null;

/** A task as the rules see it: its key and the countries it works in. A bare key (an old call) carries no countries. */
export type TaskRef = string | { key: string; countries?: readonly string[] | null };

/**
 * Does a rule of this scope apply to this task? `all` always; a task key only to that task; a COUNTRY only to a task whose countries hold it (a task with no countries gets no country rule). With no task at all (a check that is
 * not about one task) every scope applies — nothing is skipped silently.
 */
export function scopeApplies(scope: string, task?: TaskRef): boolean {
  if (scope === "all" || !task) return true;
  const ref = typeof task === "string" ? { key: task, countries: [] as readonly string[] } : task;
  const c = scopeCountry(scope);
  if (c) return (ref.countries ?? []).includes(c);
  return scope === ref.key;
}

/**
 * The rules as ONE task meets them: a rule of a country the task works in becomes a rule of that task (its scope is the task's key), a rule of another country is left out, and every other rule is exactly as it was.
 * The checks that only know a task's key (`timeAllows`, `messageViolations`, `checkRepeats`) then work unchanged.
 */
export function rulesForTask<T extends { scope: string }>(rules: readonly T[], task: { key: string; countries?: readonly string[] | null }): T[] {
  return rules.flatMap((r) => (scopeCountry(r.scope) ? (scopeApplies(r.scope, task) ? [{ ...r, scope: task.key }] : []) : [r]));
}

/** The first thing wrong with a rule, in words; null when it is sound. */
export function validateRule(r: Pick<RuleLike, "kind" | "segs" | "then" | "scope">): string | null {
  const bad = ruleSegsRefusal(r.kind, r.segs);
  if (bad) return bad;
  if (r.then && !(BREAK_ACTIONS as readonly string[]).includes(r.then)) return "«وإذا انكسرت» مش من الخيارات";
  if (!SCOPE_RE.test(r.scope)) return SCOPE_SENTENCE;
  const v = valuesOf(r.segs);
  if (r.kind === "time" && !parseWindow(v.window ?? "")) return "الوقت لازم يكون من ساعة لساعة، مثلاً 10:00-22:00";
  if (r.kind === "mix") {
    const n = Number(v.percent);
    if (!Number.isInteger(n) || n < 1 || n > 100) return "النسبة رقم من 1 لـ 100";
  }
  if (r.kind === "limit" && !/^(set|counter):/.test(v.cond ?? "") && !(v.cond ?? "").trim()) return "اكتب الشرط";
  return null;
}

// ───────────────────────────── conflicts ─────────────────────────────

export interface Conflict {
  /** the rule it contradicts (its id or key) */
  with: string;
  /** why, in words, naming the other rule's sentence */
  reason: string;
}

const norm = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
// a country and a task may meet (a task of that country), so they count as overlapping; two different countries never do (T10 · D174)
const overlaps = (a: string, b: string) => {
  if (a === "all" || b === "all" || a === b) return true;
  const ca = scopeCountry(a);
  const cb = scopeCountry(b);
  return ca && cb ? ca === cb : !!(ca || cb);
};
const idOf = (r: RuleLike) => r.id ?? r.key ?? "";

function windowsOverlap(a: { from: number; to: number }, b: { from: number; to: number }): boolean {
  // each window as the minutes of the day it covers (an overnight one wraps)
  const covers = (w: { from: number; to: number }, t: number) => (w.from < w.to ? t >= w.from && t < w.to : t >= w.from || t < w.to);
  for (let t = 0; t < 1440; t += 5) if (covers(a, t) && covers(b, t)) return true;
  return false;
}

/**
 * The rules this one contradicts (or repeats) among those that are on and apply to the same task. A rule is refused when the list is not empty. What counts:
 *   · the same rule again (same shape, same words, same scope);
 *   · «لازم … يكون فيها X» and «ممنوع … X» — the same word asked for and banned;
 *   · two «… بس <window>» for the same thing whose windows never meet (nothing would ever be allowed);
 *   · two «لازم N٪ على الأقل من …» for the same thing, with different words, that add up to more than 100٪.
 */
export function findConflicts(candidate: RuleLike, existing: readonly RuleLike[], ctx?: PieceContext): Conflict[] {
  const out: Conflict[] = [];
  const cv = valuesOf(candidate.segs);
  for (const other of existing) {
    if (!other.enabled || (idOf(candidate) !== "" && idOf(other) === idOf(candidate))) continue;
    if (!overlaps(candidate.scope, other.scope)) continue;
    const ov = valuesOf(other.segs);
    const says = renderRule(other.kind, other.segs, ctx);
    if (other.kind === candidate.kind && other.scope === candidate.scope && JSON.stringify([...other.segs].sort((a, b) => a.slot.localeCompare(b.slot))) === JSON.stringify([...candidate.segs].sort((a, b) => a.slot.localeCompare(b.slot)))) {
      out.push({ with: idOf(other), reason: `موجودة مسبقاً: «${says}»` });
      continue;
    }
    const pair = (k1: string, k2: string) => (candidate.kind === k1 && other.kind === k2 ? { ban: cv, must: ov } : candidate.kind === k2 && other.kind === k1 ? { ban: ov, must: cv } : null);
    const bm = pair("ban", "must");
    if (bm && norm(bm.ban.value) !== "" && norm(bm.ban.value) === norm(bm.must.value) && bm.must.how !== "تكون بصيغة") out.push({ with: idOf(other), reason: `بتناقض «${says}»: نفس الكلمة مطلوبة وممنوعة` });
    if (candidate.kind === "time" && other.kind === "time" && norm(cv.what) === norm(ov.what)) {
      const a = parseWindow(cv.window ?? "");
      const b = parseWindow(ov.window ?? "");
      if (a && b && !windowsOverlap(a, b)) out.push({ with: idOf(other), reason: `بتناقض «${says}»: الوقتين ما بيلتقوا، فما رح يسمح بشي` });
    }
    if (candidate.kind === "mix" && other.kind === "mix" && norm(cv.what) === norm(ov.what) && norm(cv.value) !== norm(ov.value)) {
      const sum = Number(cv.percent) + Number(ov.percent);
      if (sum > 100) out.push({ with: idOf(other), reason: `بتناقض «${says}»: المجموع ${sum}٪ أكتر من 100٪` });
    }
  }
  return out;
}

// ───────────────────────────── what an agent reads ─────────────────────────────

/** A rule as `get_rules` hands it to an agent: the sentence, what to do when it is broken, who it covers. */
export function ruleForAgent(r: RuleLike, ctx?: PieceContext): { key: string | null; kind: string; sentence: string; then: string | null; scope: string; enabled: boolean } {
  return { key: r.key ?? null, kind: r.kind, sentence: renderRule(r.kind, r.segs, ctx), then: r.then ?? null, scope: r.scope, enabled: r.enabled };
}

// ───────────────────────────── what the site can check itself ─────────────────────────────

const appliesTo = (r: RuleLike, task?: TaskRef) => r.enabled && scopeApplies(r.scope, task);

/** The minute of the Amman day. */
const minuteOf = (now: Date): number => {
  const c = ammanClock(now);
  return c.hour * 60 + c.minute;
};

/** May `what` happen now? «{what} بس {window}»: allowed only inside every window that names it. Returns the rule that says no, with the time the window opens again. */
export function timeAllows(rules: readonly RuleLike[], what: string, now: Date, task?: TaskRef): { ok: true } | { ok: false; rule: RuleLike; opensAt: string } {
  const t = minuteOf(now);
  for (const r of rules) {
    if (r.kind !== "time" || !appliesTo(r, task)) continue;
    const v = valuesOf(r.segs);
    if (norm(v.what) !== norm(what)) continue;
    const w = parseWindow(v.window ?? "");
    if (!w) continue;
    const inside = w.from < w.to ? t >= w.from && t < w.to : t >= w.from || t < w.to;
    if (!inside) return { ok: false, rule: r, opensAt: `${String(Math.floor(w.from / 60)).padStart(2, "0")}:${String(w.from % 60).padStart(2, "0")}` };
  }
  return { ok: true };
}

/** «ممنوع يتكرر {what} خلال {period}»: has the same thing (by its own key: a product, an idea, a video, a message) been done inside the period? `history` are the moments it was. */
export function onceViolation(rules: readonly RuleLike[], what: string, history: readonly Date[], now: Date, task?: TaskRef): RuleLike | null {
  for (const r of rules) {
    if (r.kind !== "once" || !appliesTo(r, task)) continue;
    const v = valuesOf(r.segs);
    if (norm(v.what) !== norm(what)) continue;
    const span = PERIOD_MS[v.period ?? ""];
    if (span && history.some((h) => now.getTime() - h.getTime() < span && h.getTime() <= now.getTime())) return r;
  }
  return null;
}

/** «لازم {كل رسالة} {يكون فيها · يخلص مع · تكون بصيغة} {X}»: the rules a text breaks, for a target («كل رسالة» · «كل منشور» · «كل تشغيل» …). */
export function messageViolations(text: string, rules: readonly RuleLike[], target: string, task?: TaskRef): RuleLike[] {
  const t = norm(text);
  return rules.filter((r) => {
    if (r.kind !== "must" || !appliesTo(r, task)) return false;
    const v = valuesOf(r.segs);
    if (norm(v.target) !== norm(target)) return false;
    const want = norm(v.value);
    if (!want) return false;
    if (v.how === "يخلص مع") return !t.endsWith(want);
    return !t.includes(want);
  });
}

/**
 * THE VIDEO VERDICT RULES (owner 16/12 12:25–12:30) — pure. Inside an ad group, each video gets a verdict, from rules the owner WRITES and edits in the rules editor:
 *   the condition (pieces):  the group's state · the video's share of the group's spend (%) · the days it ran · the cost of its real order · its real orders · its spend · how many times it was wronged
 *   the result:              ناجح · مظلوم · فاشل, and «وقّف إعلانو» or «خلّيه»
 * Nothing here is a fixed behaviour: the owner's two rules (a stopped group: a small share = wronged, spent and sold nothing = failed · a running group: a small share after the days of grace = wronged and stopped,
 * sells at the limit = success) are only the DEFAULT rules (`DEFAULT_VIDEO_RULES`), each number editable; he adds his own from the same pieces. The first rule that holds decides (the order is his).
 * A fact that is not known (no real order to divide by, no cost) makes a condition on it «not holding»: never a guess, never zero. A rule with an empty number is incomplete and holds for nobody until he types it.
 * What the verdict does NOT do: it does not replace `judgeRun` (the bank's own verdict of a finished run, with its dollar and hour limits, which stay as they are) and it does not itself stop an ad:
 * the stop is carried out by the night round only for a rule whose MODE the owner set to «تنفيذي بزر تأكيد» or «تنفيذي» (src/core/rule-mode.ts: a rule he writes starts as «عارض»), through the same gates as every other pause.
 */

import { z } from "zod";
import { RULE_MODES, RULE_MODE_AR, isRuleMode, type RuleMode } from "./rule-mode";

export const VERDICTS = ["success", "wronged", "failed"] as const;
export type Verdict = (typeof VERDICTS)[number];
export const VERDICT_AR: Record<Verdict, string> = { success: "ناجح", wronged: "مظلوم", failed: "فاشل" };

/** the group's state: a running group is a successful one, a stopped one is a failed one (the owner's words) */
export const GROUP_STATES = ["success", "failed"] as const;
export type GroupState = (typeof GROUP_STATES)[number];
export const GROUP_STATE_AR: Record<GroupState, string> = { success: "ناجحة (شغّالة)", failed: "فاشلة (موقّفة)" };

export type FieldKey = "groupState" | "sharePct" | "days" | "cpo" | "orders" | "spend" | "wrongedTimes";
export interface FieldDef {
  key: FieldKey;
  ar: string;
  kind: "pick" | "number";
  min: number;
  max: number;
  unit: string;
}
/** the pieces a condition is made of (the editor draws them from this list) */
export const FIELDS: readonly FieldDef[] = [
  { key: "groupState", ar: "حالة المجموعة", kind: "pick", min: 0, max: 0, unit: "" },
  { key: "sharePct", ar: "حصة الفيديو من صرف المجموعة", kind: "number", min: 0, max: 100, unit: "%" },
  { key: "days", ar: "أيام تشغيل الفيديو", kind: "number", min: 0, max: 3650, unit: "يوم" },
  { key: "cpo", ar: "تكلفة طلبه الحقيقي", kind: "number", min: 0, max: 100_000, unit: "$" },
  { key: "orders", ar: "طلباته الحقيقية", kind: "number", min: 0, max: 1_000_000, unit: "طلب" },
  { key: "spend", ar: "صرفه", kind: "number", min: 0, max: 10_000_000, unit: "$" },
  { key: "wrongedTimes", ar: "صار مظلوم كم مرة", kind: "number", min: 0, max: 10, unit: "مرة" },
];
export const fieldOf = (k: string): FieldDef | undefined => FIELDS.find((f) => f.key === k);

export const OPS = ["lt", "lte", "gt", "gte", "eq"] as const;
export type Op = (typeof OPS)[number];
export const OP_AR: Record<Op, string> = { lt: "أقل من", lte: "أقل من أو يساوي", gt: "أكتر من", gte: "أكتر من أو يساوي", eq: "بالضبط" };

/** `value` is a number for a number field, a group state for the state field, and `null` while the owner has not typed it */
export interface Condition {
  field: FieldKey;
  op: Op;
  value: number | GroupState | null;
}

export interface VideoRule {
  id: string;
  name: string;
  enabled: boolean;
  /** all of them must hold */
  when: Condition[];
  result: Verdict;
  /** the verdict stops the video's ad (carried out only by the night round, and only in the mode below) */
  stop: boolean;
  /** عارض (colours and tells, the default of a rule he writes) · تنفيذي بزر تأكيد (a request he presses) · تنفيذي (the night round stops it, through the pause gate) */
  mode: RuleMode;
}

export interface VideoVerdictDoc {
  rules: VideoRule[];
  /** a running group never ends with fewer live videos than this after the stops (the owner: «ما بيوقف آخر فيديوين») */
  keepMin: number;
}

export const MAX_RULES = 30;
export const MAX_CONDITIONS = 8;
export const DEFAULT_KEEP_MIN = 2;

/**
 * The two rules the owner dictated, as ordinary rules (every number editable), and the one he suggested, switched OFF. A number he did not give is empty (`null`): the rule holds for nobody until he types it
 * (the cost limit is his: the same «success» limit he keeps for the bank).
 */
export const DEFAULT_VIDEO_RULES: readonly VideoRule[] = [
  {
    id: "failed-group-small-share",
    name: "مجموعة فاشلة: حصته قليلة = مظلوم",
    enabled: true,
    when: [
      { field: "groupState", op: "eq", value: "failed" },
      { field: "sharePct", op: "lt", value: 10 },
    ],
    result: "wronged",
    stop: false,
    mode: "show",
  },
  {
    id: "failed-group-spent-no-sale",
    name: "مجموعة فاشلة: أخد صرف وما باع = فاشل",
    enabled: true,
    when: [
      { field: "groupState", op: "eq", value: "failed" },
      { field: "spend", op: "gt", value: 0 },
      { field: "orders", op: "eq", value: 0 },
    ],
    result: "failed",
    stop: true,
    mode: "show",
  },
  {
    id: "success-group-small-share",
    name: "مجموعة ناجحة: حصته قليلة بعد أيام الفرصة = مظلوم وبيوقف",
    enabled: true,
    when: [
      { field: "groupState", op: "eq", value: "success" },
      { field: "sharePct", op: "lt", value: 10 },
      { field: "days", op: "gte", value: 7 },
    ],
    result: "wronged",
    stop: true,
    mode: "show",
  },
  {
    id: "success-group-sells-at-limit",
    name: "مجموعة ناجحة: بيبيع بالحد = ناجح وبيضل",
    enabled: true,
    when: [
      { field: "groupState", op: "eq", value: "success" },
      { field: "orders", op: "gte", value: 1 },
      { field: "cpo", op: "lte", value: null },
    ],
    result: "success",
    stop: false,
    mode: "show",
  },
  {
    id: "success-group-cost-over-limit",
    name: "مقترح: مجموعة ناجحة وتكلفة طلبه فوق الحد بعد 3 أيام = فاشل وبيوقف",
    enabled: false,
    when: [
      { field: "groupState", op: "eq", value: "success" },
      { field: "days", op: "gte", value: 3 },
      { field: "cpo", op: "gt", value: null },
    ],
    result: "failed",
    stop: true,
    mode: "show",
  },
];

export const DEFAULT_VIDEO_DOC: VideoVerdictDoc = { rules: DEFAULT_VIDEO_RULES.map(cloneRule), keepMin: DEFAULT_KEEP_MIN };

function cloneRule(r: VideoRule): VideoRule {
  return { ...r, when: r.when.map((c) => ({ ...c })) };
}

// ───────────────────────────── reading what is stored ─────────────────────────────

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const ID_RE = /^[a-z0-9][a-z0-9-]{0,60}$/;

function conditionOf(raw: unknown): Condition | null {
  if (!isObj(raw)) return null;
  const f = fieldOf(String(raw.field));
  if (!f || !(OPS as readonly string[]).includes(String(raw.op))) return null;
  const op = raw.op as Op;
  if (f.kind === "pick") {
    // the state is «is», never «more than»
    if (op !== "eq") return null;
    return { field: f.key, op, value: (GROUP_STATES as readonly string[]).includes(String(raw.value)) ? (raw.value as GroupState) : null };
  }
  const v = raw.value;
  const ok = typeof v === "number" && Number.isFinite(v) && v >= f.min && v <= f.max;
  return { field: f.key, op, value: ok ? v : null };
}

function ruleOf(raw: unknown, i: number): VideoRule | null {
  if (!isObj(raw)) return null;
  const rawWhen = Array.isArray(raw.when) ? raw.when.slice(0, MAX_CONDITIONS) : [];
  const when = rawWhen.map(conditionOf).filter((c): c is Condition => c !== null);
  // a condition the reader cannot understand is never dropped quietly: the rule would get broader (and could stop more ads than the owner wrote), so the whole rule goes
  if (when.length !== rawWhen.length) return null;
  if (!(VERDICTS as readonly string[]).includes(String(raw.result))) return null;
  const id = typeof raw.id === "string" && ID_RE.test(raw.id) ? raw.id : `rule-${i + 1}`;
  const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 120) : "";
  return { id, name: name || `قاعدة ${i + 1}`, enabled: raw.enabled === true, when, result: raw.result as Verdict, stop: raw.stop === true, mode: isRuleMode(raw.mode) ? raw.mode : "show" };
}

/** The setting as stored. Nothing stored (or unreadable) = the owner's default rules, off to run; a stored list is what he wrote, even an empty one. Whatever is wrong in one rule drops that rule only. */
export function parseVideoDoc(raw: unknown): VideoVerdictDoc {
  if (!isObj(raw) || !Array.isArray(raw.rules)) return { rules: DEFAULT_VIDEO_DOC.rules.map(cloneRule), keepMin: isObj(raw) ? keepOf(raw.keepMin) : DEFAULT_KEEP_MIN };
  const seen = new Set<string>();
  const rules: VideoRule[] = [];
  raw.rules.slice(0, MAX_RULES).forEach((r, i) => {
    const rule = ruleOf(r, i);
    if (!rule) return;
    if (seen.has(rule.id)) rule.id = `${rule.id}-${i + 1}`;
    seen.add(rule.id);
    rules.push(rule);
  });
  return { rules, keepMin: keepOf(raw.keepMin) };
}

function keepOf(v: unknown): number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 50 ? v : DEFAULT_KEEP_MIN;
}

// ───────────────────────────── saying a rule ─────────────────────────────

const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function conditionText(c: Condition): string {
  const f = fieldOf(c.field)!;
  if (f.kind === "pick") return `${f.ar} ${c.value === null ? "…" : c.value === "success" ? "ناجحة" : "فاشلة"}`;
  return `${f.ar} ${OP_AR[c.op]} ${c.value === null ? "…" : nf.format(c.value as number)}${f.unit ? ` ${f.unit}` : ""}`;
}

/** «لو … و… ← مظلوم · وقّف إعلانو» — what the screen and the explanation say */
export function ruleSentence(r: Pick<VideoRule, "when" | "result" | "stop" | "mode">): string {
  const cond = r.when.length ? r.when.map(conditionText).join(" و") : "دايماً";
  return `لو ${cond} ← ${VERDICT_AR[r.result]}${r.stop ? ` · وقّف إعلانو (${RULE_MODE_AR[r.mode]})` : " · خلّيه"}`;
}

/** what is missing for a rule to be able to hold (words for the screen); empty = complete */
export function ruleGaps(r: Pick<VideoRule, "when">): string[] {
  const gaps: string[] = [];
  if (r.when.length === 0) gaps.push("ما فيها شرط");
  for (const c of r.when) if (c.value === null) gaps.push(`اكتب رقم «${fieldOf(c.field)!.ar}»`);
  return gaps;
}

// ───────────────────────────── judging ─────────────────────────────

/** What is known about one video inside one group. `null` = not known (never zero). */
export interface VideoFacts {
  groupState: GroupState;
  /** the video's share of its group's spend, 0..100 */
  sharePct: number | null;
  days: number | null;
  /** cost of a real order (null with no real order) */
  cpo: number | null;
  orders: number | null;
  spend: number | null;
  wrongedTimes: number | null;
}

function holds(c: Condition, f: VideoFacts): boolean {
  if (c.value === null) return false;
  if (c.field === "groupState") return f.groupState === c.value;
  const actual = f[c.field as Exclude<FieldKey, "groupState">];
  if (actual === null || actual === undefined) return false;
  const v = c.value as number;
  switch (c.op) {
    case "lt": return actual < v;
    case "lte": return actual <= v;
    case "gt": return actual > v;
    case "gte": return actual >= v;
    case "eq": return actual === v;
  }
}

export interface VideoVerdictResult {
  verdict: Verdict;
  stop: boolean;
  ruleId: string;
  ruleName: string;
  mode: RuleMode;
}

/** The first enabled rule that holds decides; none holds = no verdict (the video is left as it is). */
export function judgeVideo(f: VideoFacts, rules: readonly VideoRule[]): VideoVerdictResult | null {
  for (const r of rules) {
    if (!r.enabled || r.when.length === 0) continue;
    if (r.when.every((c) => holds(c, f))) return { verdict: r.result, stop: r.stop, ruleId: r.id, ruleName: r.name, mode: r.mode };
  }
  return null;
}

/** «wronged» for a video that was already wronged as many times as the bank allows is failed (the bank's own rule, `settle`): shown as failed, and it stops. */
export function settleVerdict(r: VideoVerdictResult, wrongedTimes: number, maxWrongedTimes: number): VideoVerdictResult {
  if (r.verdict !== "wronged") return r;
  if (!Number.isSafeInteger(maxWrongedTimes) || wrongedTimes >= maxWrongedTimes) return { ...r, verdict: "failed", stop: true };
  return r;
}

/** a group's state from its status word: running = successful, stopped = failed */
export function groupStateOf(status: string): GroupState {
  return /PAUSED|ARCHIVED|DELETED/.test(status) ? "failed" : "success";
}

// ───────────────────────────── the colours (the owner's three) ─────────────────────────────

export type Tone = "ok" | "wronged" | "bad";
export const VERDICT_TONE: Record<Verdict, Tone> = { success: "ok", wronged: "wronged", failed: "bad" };
/** the group layer has two colours only: running = green, stopped = red */
export const GROUP_TONE: Record<GroupState, Tone> = { success: "ok", failed: "bad" };

// ───────────────────────────── which stops may be carried out ─────────────────────────────

export interface LiveVideo {
  adId: string;
  stop: boolean;
  /** smaller first: the least deserving goes first when only some may stop */
  sharePct: number;
}

/**
 * Of the videos of ONE running group that the verdicts say to stop, the ones that may be stopped now: the group is never left with fewer than `keepMin` live videos, and never with none
 * (a `keepMin` of 0 still keeps one: the lowest share goes first). `live` = how many live videos the group has now.
 */
export function stopsAllowed(live: number, wanted: readonly LiveVideo[], keepMin: number): LiveVideo[] {
  const room = Math.max(0, live - Math.max(1, keepMin));
  return [...wanted].sort((a, b) => a.sharePct - b.sharePct || (a.adId < b.adId ? -1 : 1)).slice(0, room);
}

// ───────────────────────────── the door's schema (strict: a key the reader does not know is refused, not dropped) ─────────────────────────────

const conditionSchema = z
  .object({ field: z.enum(["groupState", "sharePct", "days", "cpo", "orders", "spend", "wrongedTimes"]), op: z.enum(OPS), value: z.union([z.number().finite(), z.enum(GROUP_STATES), z.null()]) })
  .strict()
  .refine((c) => {
    const f = fieldOf(c.field)!;
    if (c.value === null) return true;
    if (f.kind === "pick") return c.op === "eq" && typeof c.value === "string";
    return typeof c.value === "number" && c.value >= f.min && c.value <= f.max;
  }, "الرقم أو الحالة مش بحدودها");

const ruleSchema = z
  .object({ id: z.string().regex(ID_RE, "اسم داخلي للقاعدة مش صالح"), name: z.string().trim().min(1, "اكتب اسم للقاعدة").max(120, "اسم القاعدة أطول من 120 حرف"), enabled: z.boolean(), when: z.array(conditionSchema).max(MAX_CONDITIONS, "شروط القاعدة أكتر من 8"), result: z.enum(VERDICTS), stop: z.boolean(), mode: z.enum(RULE_MODES) })
  .strict();

/** the stored document as the settings door takes it; `null` = back to the owner's default rules */
export const videoDocSchema = z
  .object({ rules: z.array(ruleSchema).max(MAX_RULES, "القواعد أكتر من 30"), keepMin: z.number().int("عدد الفيديوهات لازم يكون رقم صحيح").min(0, "عدد الفيديوهات من 0 لـ50").max(50, "عدد الفيديوهات من 0 لـ50") })
  .strict()
  .refine((d) => new Set(d.rules.map((r) => r.id)).size === d.rules.length, "اسم داخلي مكرر بين القواعد")
  .nullable();

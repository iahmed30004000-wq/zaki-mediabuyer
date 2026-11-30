/**
 * LEGO · L4 — WHAT THE PLANNER MAY LOAD (docs/lego/SPEC.md): the owner's systems and what is inside them, his team and who reaches what, his sentence rules, his goals and the counters they count.
 * This is the SHAPE of every push (strict, bounded) and the checks that need no database; `src/server/lego-push.ts` writes. The rules of every one of them, the same:
 *   · nothing of a customer (a name, a phone, an address, an e-mail, a key) is accepted anywhere in a push: the whole push is refused for it, not cleaned;
 *   · `dry_run: true` says what would happen and writes nothing;
 *   · idempotent by key: the same push twice is the same data (the answer says «unchanged» for what did not move);
 *   · and none of it is ever committed to this public repo — the data arrives through these doors and lives in the database.
 */
import { z } from "zod";
import { SET_KEYS } from "./numbers";
import { ACTOR_PRESETS, BREAK_ACTIONS, CAPABILITIES, REACH_STATES, REACH_WAYS, RULE_SHAPES } from "./pieces";
import { PERMISSIONS } from "./workflow";
import { refuseIfPrivate } from "./push-rows";

const KEY = /^[a-z][a-z0-9_-]{1,31}$/;
const COUNTER_KEY = /^[a-z][a-z0-9_-]{1,39}$/;
const text = (n: number) => z.string().trim().min(1).max(n);
const key = (what: string) => z.string().trim().regex(KEY, `${what}: حروف إنجليزية صغيرة وأرقام و - و _ (2–32)`);

const dry = z.boolean().optional().describe("true: بيقلك شو رح يصير وما بيكتب شي");

// ───────────── systems ─────────────

export const SystemObjectIn = z
  .object({
    capability: z.enum(CAPABILITIES),
    label: text(120).describe("اسم الغرض بكلام المالك (شيت · مجلد · صفحة · لوح)"),
    permission: z.enum(PERMISSIONS).optional().describe("green · yellow · red · black — صلاحية الغرض نفسه"),
    ref: z.string().trim().min(1).max(200).regex(/^[A-Za-z0-9_\-!:.'$ ]+$/, "ref: معرّف الغرض عند نظامه (حروف وأرقام و - _ ! : .)").optional().describe("وين عايش الغرض بنظامه (معرّف الشيت أو المجلد أو المحادثة) — بيستعمله الموقع لما بينفّذ القطعة لحاله"),
    active: z.boolean().optional(),
  })
  .strict();

export const SystemIn = z
  .object({
    key: key("key"),
    name: text(80),
    icon: z.string().trim().regex(/^[A-Za-z][A-Za-z0-9]{0,39}$/, "icon: اسم أيقونة lucide").optional(),
    capabilities: z.array(z.enum(CAPABILITIES)).max(CAPABILITIES.length).describe("شو بيعمل النظام: " + CAPABILITIES.join(" · ")),
    active: z.boolean().optional(),
    order: z.number().int().min(0).max(999).optional(),
    objects: z.array(SystemObjectIn).max(100).optional(),
  })
  .strict();

export const PushSystemsInput = z
  .object({
    systems: z.array(SystemIn).min(1).max(60),
    replace_objects: z.boolean().optional().describe("true: غرض النظام اللي غاب عن قائمته بيتطفّى (ولا شي بينحذف)"),
    dry_run: dry,
  })
  .strict();
export type PushSystemsInputT = z.infer<typeof PushSystemsInput>;

// ───────────── directory ─────────────

export const ActorIn = z
  .object({
    key: key("key"),
    name: text(60),
    kind: z.enum(["agent", "person"]),
    team: z.string().trim().regex(/^[a-z][a-z0-9_-]{0,31}$/).nullable().optional(),
    preset: z.enum(ACTOR_PRESETS.map((p) => p.key) as [string, ...string[]]).nullable().optional().describe("من " + ACTOR_PRESETS.map((p) => p.key).join(" · ")),
    thinks: z.boolean().optional().describe("بيفهم ويكتب (موديل). الافتراضي من القالب"),
    active: z.boolean().optional(),
    look: z.record(z.string().max(40), z.union([z.string().max(40), z.number(), z.boolean()])).optional().describe("شكل الشخصية: لون (1–6) وإكسسوار — بيانات بس"),
  })
  .strict();

export const ReachIn = z
  .object({
    actor: key("actor"),
    system: key("system"),
    state: z.enum(REACH_STATES).describe("ok · limited · cut"),
    way: z.enum(REACH_WAYS.map((w) => w.key) as [string, ...string[]]).optional().describe(REACH_WAYS.map((w) => `${w.key} = ${w.name}`).join(" · ")),
    note: text(200).optional(),
  })
  .strict();

export const PushDirectoryInput = z
  .object({
    actors: z.array(ActorIn).max(200).optional(),
    reach: z.array(ReachIn).max(1000).optional(),
    dry_run: dry,
  })
  .strict();
export type PushDirectoryInputT = z.infer<typeof PushDirectoryInput>;

// ───────────── sentence rules ─────────────

export const RuleSegIn = z
  .object({
    slot: z.string().trim().regex(/^[a-z][A-Za-z0-9_]{0,23}$/),
    value: z.string().trim().max(300),
  })
  .strict();

export const SentenceRuleIn = z
  .object({
    key: key("key"),
    kind: z.enum(RULE_SHAPES.map((r) => r.key) as [string, ...string[]]).describe(RULE_SHAPES.map((r) => r.key).join(" · ")),
    segs: z.array(RuleSegIn).min(0).max(12).describe("كلمات الجملة: [{slot, value}] حسب شكل القاعدة"),
    then: z.enum(BREAK_ACTIONS).nullable().optional().describe("«وإذا انكسرت»"),
    scope: z.string().trim().regex(/^(all|[a-z0-9-]{2,60})$/).optional().describe("all أو مفتاح مهمة"),
    enabled: z.boolean().optional(),
    order: z.number().int().min(0).max(999).optional(),
  })
  .strict();

export const PushSentenceRulesInput = z
  .object({
    rules: z.array(SentenceRuleIn).min(1).max(100),
    dry_run: dry,
  })
  .strict();
export type PushSentenceRulesInputT = z.infer<typeof PushSentenceRulesInput>;

// ───────────── goals and counters ─────────────

export const GOAL_PERIODS = ["day", "week", "month"] as const;
export const GOAL_IF_BEHIND = ["notify", "plan", "task"] as const;

export const GoalIn = z
  .object({
    key: key("key"),
    name: text(80),
    counts: z.string().trim().min(2).max(40).describe("شو بينعدّ: مفتاح رقم من أرقام الموقع، أو مفتاح عدّاد (push_counters)"),
    unit: text(20).optional(),
    target: z.number().positive().max(1e12),
    period: z.enum(GOAL_PERIODS),
    scope: z.string().trim().regex(/^(all|[a-z0-9-]{2,60})$/).optional(),
    if_behind: z.enum(GOAL_IF_BEHIND).optional().describe("notify · plan · task"),
    if_behind_task: z.string().trim().regex(/^[a-z0-9-]{2,60}$/).nullable().optional().describe("مفتاح المهمة لما if_behind=task"),
    enabled: z.boolean().optional(),
    order: z.number().int().min(0).max(999).optional(),
  })
  .strict();

export const PushGoalsInput = z.object({ goals: z.array(GoalIn).min(1).max(60), dry_run: dry }).strict();
export type PushGoalsInputT = z.infer<typeof PushGoalsInput>;

export const CounterIn = z
  .object({
    key: z.string().trim().regex(COUNTER_KEY, "key: حروف إنجليزية صغيرة وأرقام و - و _"),
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "day: YYYY-MM-DD بتوقيت عمّان"),
    value: z.number().finite().min(-1e12).max(1e12),
    source: z.string().trim().regex(/^[a-z][a-z0-9_-]{1,31}$|^manual$/).optional(),
  })
  .strict();
export const PushCountersInput = z.object({ counters: z.array(CounterIn).min(1).max(500), dry_run: dry }).strict();
export type PushCountersInputT = z.infer<typeof PushCountersInput>;

// ───────────── report_reach ─────────────

export const ReportReachInput = z
  .object({
    reach: z.array(z.object({ system: key("system"), state: z.enum(REACH_STATES), way: z.enum(REACH_WAYS.map((w) => w.key) as [string, ...string[]]).optional(), note: text(200).optional() }).strict()).min(1).max(60).describe("وين بتوصل وين لأ — الموقع بيصدّقك ويعرضه على مكتبك"),
    dry_run: dry,
  })
  .strict();
export type ReportReachInputT = z.infer<typeof ReportReachInput>;

// ───────────── checks that need no database ─────────────

/** Every string inside a value, however deep: what a push says, to be read by the privacy filter. */
export function stringsIn(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) for (const x of v) stringsIn(x, out);
  else if (v && typeof v === "object") for (const x of Object.values(v)) stringsIn(x, out);
  return out;
}

/** The refusal for a push with a customer's data (a phone, an e-mail, a key) anywhere in it; null when it is clean. The whole push is refused, never cleaned. */
export const refusalForData = (input: unknown): string | null => refuseIfPrivate(...stringsIn(input));

/** `counts` of a goal: a number of the site's own set, or a counter key (a pushed one). Anything else is not countable. */
export const isCountable = (counts: string): boolean => (SET_KEYS as readonly string[]).includes(counts) || COUNTER_KEY.test(counts);

/** The first thing wrong with a rule's words for its shape (an unknown slot, an empty value), in words; null when it is sound. */
export function ruleSegsRefusal(kind: string, segs: readonly { slot: string; value: string }[]): string | null {
  const shape = RULE_SHAPES.find((r) => r.key === kind);
  if (!shape) return "شكل القاعدة مش معروف";
  // A7: a refusal names a box by what it asks («تكون كيف؟»), never by its key
  const name = (key: string) => `«${shape.slots.find((x) => x.key === key)?.label ?? "خانة"}»`;
  const known = new Set(shape.slots.map((s) => s.key));
  const seen = new Set<string>();
  for (const s of segs) {
    if (!known.has(s.slot)) return `في خانة مش من هالقاعدة (خاناتها: ${shape.slots.map((x) => name(x.key)).join("، ")})`;
    if (seen.has(s.slot)) return `الخانة ${name(s.slot)} مكررة`;
    seen.add(s.slot);
    if (!s.value.trim()) return `الخانة ${name(s.slot)} فاضية`;
    const spec = shape.slots.find((x) => x.key === s.slot)!;
    if (spec.closed && spec.options && !spec.options.includes(s.value)) return `الخانة ${name(s.slot)}: اختار من الخيارات`;
  }
  const missing = shape.slots.filter((s) => !s.optional && s.default === undefined && !seen.has(s.key)).map((s) => name(s.key));
  if (missing.length) return `ناقص: ${missing.join("، ")}`;
  return null;
}

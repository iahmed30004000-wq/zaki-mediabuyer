/**
 * THE THREE MODES OF A RULE (owner 16/12: «كل قاعدة إلها تلات أوضاع») — pure.
 *
 *   عارض (show)                 the rule colours and tells («شفت كذا، كان رح أعمل كذا») and nothing more: no change is prepared, nothing waits, nothing is sent to Meta.
 *   تنفيذي بزر تأكيد (confirm)  the rule prepares the action (a change set, a request to stop) and waits for ONE press by the owner on the site.
 *   تنفيذي (auto)               the rule does it by itself and tells him — through the same gates as before (the account's own choice, the last ad of a group, the round's cap, the 24-hour cooldown).
 *
 * The choice is on the rule itself, in the editor. A rule the owner has not set keeps doing exactly what it does today (`null`); a rule he WRITES starts as «عارض».
 * Spending and creating (a budget raise, a new ad or group, a test) stay with an approval on the site whatever the mode: «تنفيذي» on such a rule is carried out as «بزر تأكيد», and the screen says so.
 * Nothing here reads a database or a clock.
 */
import { z } from "zod";

export const RULE_MODES = ["show", "confirm", "auto"] as const;
export type RuleMode = (typeof RULE_MODES)[number];
export const RULE_MODE_AR: Record<RuleMode, string> = { show: "عارض", confirm: "تنفيذي بزر تأكيد", auto: "تنفيذي" };
export const RULE_MODE_HINT: Record<RuleMode, string> = {
  show: "بتلوّن وبتقلّك بس: ما بتجهّز ولا بتنفّذ شي.",
  confirm: "بتجهّز الإجراء وبتستنى ضغطة منك بالموقع.",
  auto: "بتنفّذ لحالها وبتبلّغك (من نفس البوابات: اختيار الحساب، آخر إعلان، سقف الجولة).",
};
export const isRuleMode = (v: unknown): v is RuleMode => typeof v === "string" && (RULE_MODES as readonly string[]).includes(v);

export type RuleFamily = "ads" | "groups" | "scale";

export interface RuleDef {
  key: string;
  family: RuleFamily;
  title: string;
  what: string;
  /** the rule raises spend or creates something: it never runs by itself, whatever the mode */
  spends: boolean;
}

/** The rules the site has built in, with the words the owner reads. A rule the owner writes (the video verdicts) carries its own mode and is not here. */
export const RULE_DEFS: readonly RuleDef[] = [
  { key: "adset_above_breakeven", family: "ads", title: "مجموعة فوق نقطة التعادل", what: "جولة الليل بتقترح توقيف مجموعة تكلفة طلبها فوق التعادل", spends: false },
  { key: "adset_revert", family: "ads", title: "ترجيع ميزانية بعد زيادة", what: "جولة الليل بترجّع ميزانية مجموعة كبّرناها وخسرت", spends: false },
  { key: "adset_revert_pause", family: "ads", title: "توقيف مجموعة بعد ترجيع", what: "إذا الترجيع ما نفع بتقترح توقيف المجموعة", spends: false },
  { key: "ad_spend_no_sale", family: "ads", title: "إعلان صرف وما باع", what: "جولة الليل بتقترح توقيف إعلان صرف ولا مبيعة", spends: false },
  { key: "ad_spend_one_sale", family: "ads", title: "إعلان صرف وباع مبيعة وحدة", what: "جولة الليل بتقترح توقيف إعلان صرف كتير على مبيعة وحدة", spends: false },
  { key: "ad_days_above", family: "ads", title: "إعلان أيام فوق الحد", what: "جولة الليل بتقترح توقيف إعلان تكلفتو فوق الحد لأيام", spends: false },
  { key: "high_return", family: "ads", title: "منتج مرتجعاتو عالية", what: "جولة الليل بتقترح توقيف إعلانات منتج مرتجعاتو فوق الحد", spends: false },
  { key: "group_revert", family: "groups", title: "قواعد المجموعات: ترجيع", what: "ترجيع ميزانية مجموعة كبّرتها القواعد", spends: false },
  { key: "group_stop", family: "groups", title: "قواعد المجموعات: وقف", what: "توقيف مجموعة تكلفتها فوق حد الوقف", spends: false },
  { key: "group_raise", family: "groups", title: "قواعد المجموعات: زيادة", what: "زيادة ميزانية مجموعة تكلفتها تحت حد الزيادة", spends: true },
  { key: "group_replace", family: "groups", title: "قواعد المجموعات: مجموعة بديلة", what: "إنشاء مجموعة موقوفة مكان اللي وقفت", spends: true },
  { key: "scale", family: "scale", title: "سلّم التكبير", what: "رفع ميزانية إعلان ناجح خطوة وحدة", spends: true },
];
export const RULE_KEYS: readonly string[] = RULE_DEFS.map((d) => d.key);
export const ruleDef = (key: string): RuleDef | undefined => RULE_DEFS.find((d) => d.key === key);
export const FAMILY_AR: Record<RuleFamily, string> = { ads: "جولة الليل على الإعلانات", groups: "قواعد المجموعات", scale: "التكبير" };

/** the owner's choices, by rule key; a rule not in it keeps doing what it does today */
export type RuleModes = Partial<Record<string, RuleMode>>;

/** The stored value read safely: a key the site does not have or a word it does not know is dropped (never guessed). */
export function parseRuleModes(raw: unknown): RuleModes {
  const out: RuleModes = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (RULE_KEYS.includes(k) && isRuleMode(v)) out[k] = v;
  return out;
}

export interface Effective {
  /** null = the owner has not chosen: today's behaviour, untouched */
  mode: RuleMode | null;
  /** «تنفيذي» was asked on a rule that spends or creates: it is carried out as «بزر تأكيد» */
  clamped: boolean;
  /** one plain sentence for the screen and the log */
  why: string;
}

/**
 * The mode a rule runs in. `chosen` is the rule's own choice (a rule the owner wrote) or the owner's choice for a built-in one; `spends` says it raises spend or creates.
 * «تنفيذي» on a spending rule is «بزر تأكيد».
 */
export function effectiveMode(chosen: RuleMode | null | undefined, spends: boolean): Effective {
  if (!chosen) return { mode: null, clamped: false, why: "متل اليوم" };
  if (chosen === "auto" && spends) return { mode: "confirm", clamped: true, why: "الصرف والإنشاء بيضلوا بموافقتك: نفّذت «بزر تأكيد»" };
  return { mode: chosen, clamped: false, why: RULE_MODE_AR[chosen] };
}

/** the built-in rule's effective mode, from the owner's saved choices */
export const effectiveOfKey = (key: string, modes: RuleModes): Effective => effectiveMode(modes[key], ruleDef(key)?.spends ?? true);

// ───────────────────────────── the route of a pause or a cut ─────────────────────────────

export type Route = "propose" | "request" | "alarm";
const STRICT: Record<Route, number> = { alarm: 0, request: 1, propose: 2 };

/**
 * The route a rule's mode allows for a stop or a cut, put under the route the account's own choice already gave: the STRICTER of the two wins, so a mode can only narrow what the gate allows, never widen it.
 *   عارض → an alarm (a red notice with the sentence) · بزر تأكيد → a request the owner presses (a pause) or a change that waits for approval (a cut) · تنفيذي / no choice → the gate's own answer.
 * `waits` is set when the change must wait for approval even if the account's level would let it run.
 */
export function routeUnderMode(route: Route, mode: RuleMode | null, action: "pause" | "reduce"): { route: Route; waits: boolean } {
  if (mode === "show") return { route: "alarm", waits: false };
  if (mode === "confirm") {
    if (action === "pause") return { route: STRICT[route] <= STRICT.request ? route : "request", waits: false };
    return { route, waits: route === "propose" };
  }
  return { route, waits: false };
}

// ───────────────────────────── the door's schema (strict: a rule the site does not have is refused, not dropped) ─────────────────────────────

/** `null` = back to «as today» for every rule */
export const ruleModesSchema = z
  .record(z.string(), z.enum(RULE_MODES))
  .refine((o) => Object.keys(o).every((k) => RULE_KEYS.includes(k)), "قاعدة ما بنعرفها")
  .nullable();

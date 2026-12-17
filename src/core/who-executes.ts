/**
 * «مين بينفّذ» (step 12) — for each kind of action the owner says who does it: the site by itself, the site by itself except in a case he names, or the site only proposes.
 *
 * The table of `autonomy.ts` (kind × the account's level) stays the CEILING of what runs today. The owner's choice is read on top of it:
 *   - «حسب مستوى الحساب» (no choice): exactly today's table. This is where every row starts, so the starting set widens nothing.
 *   - «بيقترح»: what would run by itself waits for a person on the site. It can never narrow below «بيقترح», and it can never execute.
 *   - «لحاله»: the site's OWN code (a rule or a job; never an agent, a person's click or Telegram) executes after the simulation passes, where today it would wait for a person.
 *   - «لحاله إلا…»: the same, except a change with more items than the limit the owner types, which waits for a person.
 * What never moves, whatever is stored: the locked rows (a customer audience, above-cap spending, connecting an asset, the account's safety net), an account at level 0 (the owner's own choice
 * of «مستشار», or the drop for a restricted account / an expired key), and a person's safety stop (which goes through before any of this is read, in `propose`).
 * Pure: no database, no clock. The server reads the stored choices (`src/server/who-executes.ts`).
 */
import { modeFor, type ActionKind, type AutonomyLevel, type Mode } from "./autonomy";

export type ChoiceMode = "level" | "own" | "own_except" | "suggest";
export interface Choice {
  mode: ChoiceMode;
  /** «لحاله إلا…»: a change with MORE items than this waits for a person (1..50) */
  maxItems?: number;
}
export type Choices = Partial<Record<ActionKind, Choice>>;

export type GroupKey = "ads" | "orders" | "team";
export const GROUPS: { key: GroupKey; title: string; empty: string }[] = [
  { key: "ads", title: "على الإعلانات", empty: "" },
  { key: "orders", title: "على نظام الطلبات", empty: "ما في إجراءات هون لسا — بتظهر لما نوصل نظام الطلبات." },
  { key: "team", title: "على الفريق", empty: "ما في إجراءات هون لسا — بتظهر لما نوصل رسائل ومهام الفريق." },
];

/** The rows the owner can set, in the order the screen draws them, with the words he reads. */
export const EDITABLE: { kind: ActionKind; group: GroupKey; title: string; what: string }[] = [
  { kind: "safety_reduce", group: "ads", title: "تخفيض ميزانية", what: "الموقع بينزّل ميزانية إعلان أو مجموعة" },
  { kind: "resume", group: "ads", title: "إرجاع إعلان انوقف", what: "الموقع بيشغّل من جديد إعلان كان موقوف" },
  { kind: "raise_step", group: "ads", title: "زيادة ميزانية بخطوة", what: "الموقع بيرفع ميزانية إعلان ناجح خطوة وحدة" },
  { kind: "new_ad", group: "ads", title: "إعلان جديد", what: "الموقع بينشئ إعلان جديد" },
  { kind: "test_campaign", group: "ads", title: "بدء اختبار", what: "الموقع بيبدأ حملة اختبار جديدة" },
];

/** The rows decided per ad account, not here (step 13): this screen only reads them back as «حسب كل حساب». */
export const PER_ACCOUNT: { kind: ActionKind; group: GroupKey; title: string; what: string }[] = [
  { kind: "safety_pause", group: "ads", title: "إيقاف إعلان بيخسّرك", what: "كل حساب إلو اختياره: الموقع بيوقف لحاله (تلقائي) أو بتوقّف إنت (يدوي)" },
];

/** The rows nobody changes: they stay under «ما بتتغيّر», each with the fixed answer. */
export const LOCKED: { kind: ActionKind; title: string; fixed: string }[] = [
  { kind: "rename", title: "تغيير اسم مجموعة", fixed: "بيستنى موافقة شخص — ما بينفّذ لحاله أبداً (الموقع بيقرا الصفحة والمفهوم من الاسم)" },
  { kind: "customer_audience", title: "جمهور من بيانات الزباين", fixed: "ما بينفّذ لحاله أبداً — بيستنى موافقة شخص" },
  { kind: "above_cap", title: "صرف فوق السقف", fixed: "إنت بس" },
  { kind: "connect_asset", title: "ربط صفحة أو بكسل أو حساب", fixed: "إنت بس" },
  { kind: "safety_net", title: "شبكة أمان الحساب", fixed: "إنت بس" },
];

const EDITABLE_KINDS = new Set<ActionKind>(EDITABLE.map((e) => e.kind));
export const isEditable = (kind: string): kind is ActionKind => EDITABLE_KINDS.has(kind as ActionKind);

export const CHOICE_AR: Record<ChoiceMode, string> = { level: "حسب مستوى الحساب", own: "لحاله", own_except: "لحاله إلا…", suggest: "بيقترح" };
export const DEFAULT_MAX_ITEMS = 3;
export const MAX_ITEMS_LIMIT = 50;

/** A saved value read safely: a kind that is not editable, a mode we do not know or a bad number is dropped (never guessed upward). */
export function parseChoices(raw: unknown): Choices {
  const out: Choices = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [kind, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isEditable(kind) || !v || typeof v !== "object") continue;
    const mode = (v as { mode?: unknown }).mode;
    if (mode === "suggest") out[kind] = { mode };
    else if (mode === "own") out[kind] = { mode };
    else if (mode === "own_except") {
      const n = (v as { maxItems?: unknown }).maxItems;
      // «لحاله إلا…» with no readable limit is the safe side: it proposes
      out[kind] = Number.isInteger(n) && (n as number) >= 1 && (n as number) <= MAX_ITEMS_LIMIT ? { mode, maxItems: n as number } : { mode: "suggest" };
    }
  }
  return out;
}

export interface Resolved {
  mode: Mode;
  /** the owner's «لحاله» made an action run by itself that the table would have left to a person */
  widened: boolean;
  /** one plain sentence for the log and the screen */
  why: string;
}

/**
 * The mode a proposal gets: the table's answer for the account's level, then the owner's choice on top of it.
 * `itemCount` is how many items the change holds (for «لحاله إلا…»).
 */
export function resolveMode(kind: ActionKind, level: AutonomyLevel, choice: Choice | undefined, itemCount: number): Resolved {
  const base = modeFor(kind, level);
  const as = (mode: Mode, widened: boolean, why: string): Resolved => ({ mode, widened, why });
  if (!choice || choice.mode === "level" || !isEditable(kind)) return as(base, false, "حسب مستوى الحساب");
  // level 0 (a restricted account, an expired key, or the owner's own «مستشار»): no choice reaches past it
  if (level === 0) return as(base, false, "الحساب بمستوى مستشار — الاقتراح بس");
  const narrowed = (why: string): Resolved => (base === "auto" ? as("approval", false, why) : as(base, false, why));
  if (choice.mode === "suggest") return narrowed("الموقع بيقترح وبيستنى موافقتك");
  if (choice.mode === "own_except" && itemCount > (choice.maxItems ?? 0)) return narrowed(`أكتر من ${choice.maxItems} بنود — بيستنى موافقتك`);
  // «لحاله» (or «لحاله إلا…» inside its limit): only a mode that a person decides on the site is lifted, and only to «auto»
  if (base === "approval") return as("auto", true, "لحاله بقرارك");
  return as(base, false, "حسب مستوى الحساب");
}

/** May the site's own code run it by itself? Only a rule or a job: never an agent, a person's click or Telegram — and a widened action never from Telegram's side either. */
export function mayRunByItself(source: "rule" | "agent" | "user" | "kill_switch" | "telegram", widened: boolean): boolean {
  if (widened) return source === "rule";
  return source !== "user" && source !== "agent";
}

/** What each choice means, in the owner's words (one sentence under the row). */
export const CHOICE_HINT: Record<ChoiceMode, string> = {
  level: "زي ما هو اليوم: بيمشي حسب مستوى كل حساب، ولا شي بيتغيّر.",
  own: "الموقع بينفّذ لحاله بعد ما يجرّب التغيير ويطلع سليم — من قاعدة أو مهمة بالموقع بس، أبداً مش من وكيل ولا من تيليجرام. على حساب مستواه «مستشار» ما بيمشي.",
  own_except: "زي «لحاله»، بس إذا التغيير فيه بنود أكتر من الحد اللي بتكتبو بيستنى موافقتك.",
  suggest: "الموقع بيقترح وبس: ما بينفّذ لحاله أبداً، وبيستنى موافقتك من الموقع.",
};

/** Does moving from `before` to `after` let MORE run by itself? (the confirmation and the log both ask this one question) */
export function widensChoice(before: Choice | null | undefined, after: Choice | null | undefined): boolean {
  const rank = (c: Choice | null | undefined) => (!c ? 0 : c.mode === "own" ? 3 : c.mode === "own_except" ? 2 : 0);
  const a = rank(after);
  const b = rank(before);
  if (a > b) return true;
  return a === 2 && b === 2 && (after?.maxItems ?? 0) > (before?.maxItems ?? 0);
}

/** A cut that now waits for a person: said out loud under the row (a person's own stop still goes through at once). */
export const SAFETY_SUGGEST_WARN = "⚠️ الإيقاف أو التخفيض التلقائي صار بيستنى موافقتك. 🔧 إيقاف بتعملو بإيدك بيمشي فوراً.";
export const SAFETY_KINDS: ActionKind[] = ["safety_pause", "safety_reduce"];

/** What a change is stamped with when the owner's «لحاله» (not a level) let the site run it: the site's own act, never a person's approval. */
export const CHOICE_OWN_STAMP = "choice-own";
/** Did the SITE approve it by itself (a level or the owner's «لحاله»)? Anything else in `approvedBy` is a person. */
export const approvedBySite = (approvedBy: string | null | undefined): boolean => !!approvedBy && (approvedBy.startsWith("level-") || approvedBy === CHOICE_OWN_STAMP);

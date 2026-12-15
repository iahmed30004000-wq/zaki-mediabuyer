/**
 * STEP 19 · SOLUTIONS ON THE ORDER SYSTEM — the contract and the rules, pure. Nothing here calls anything.
 *
 * The order system (a separate system, its own database) offers «solutions» (move orders between girls · put a «no answer» back in the queue · the deferred ones). Each kind has TWO doors there: «جرّب» (try: how many
 * orders would it touch, nothing changes) and «نفّذ» (run: returns the operation number for the undo). Those doors are the order system's own (orders 1-أ and 1-ب of docs/design/site-v7-other-systems.md); until
 * they exist and the owner has put execution on the key, `doorsReady` is false and every solution stays a card for the owner, never a call.
 *
 * What this file fixes, so no screen, no model and no agent can widen it:
 *   • the kinds the site knows (a kind it does not know is refused);
 *   • what a solution may NEVER do from here: money, creating, editing or cancelling an order, any customer data — those only ever become an approval card for the owner, who does them himself;
 *   • the order of things: try first → the count it returns → the owner's choice per kind («مين بينفّذ») → run;
 *   • what a try answer must look like (a count and a key, nothing about a customer), and what a run answer is (an operation number).
 */
import { DEFAULT_MAX_ITEMS, MAX_ITEMS_LIMIT } from "./who-executes";

export const SOLUTION_KINDS = ["move_orders", "return_no_answer", "release_deferred"] as const;
export type SolutionKind = (typeof SOLUTION_KINDS)[number];

export const SOLUTION_WORDS: Record<SolutionKind, { title: string; what: string }> = {
  move_orders: { title: "نقل طلبات بين الموظفات", what: "بينقل طلبات من موظفة لموظفة" },
  return_no_answer: { title: "ترجيع «ما ردّ» للدور", what: "بيرجّع الطلبات اللي ما ردّت لدور المتابعة" },
  release_deferred: { title: "فك المؤجّل", what: "بيرجّع الطلبات المؤجّلة للشغل" },
};

export const isSolutionKind = (v: unknown): v is SolutionKind => typeof v === "string" && (SOLUTION_KINDS as readonly string[]).includes(v);

/** What a solution can never be from here: each is an approval card for the owner (who does it himself). */
export const NEVER_FROM_HERE = ["money", "create_order", "edit_order", "cancel_order", "customer_data"] as const;
export type NeverKind = (typeof NEVER_FROM_HERE)[number];
export const NEVER_WORDS: Record<NeverKind, string> = {
  money: "الفلوس",
  create_order: "إنشاء طلب",
  edit_order: "تعديل طلب",
  cancel_order: "إلغاء طلب",
  customer_data: "أي بيان زبون",
};

/** A request for a kind that is on the «never» list is not a solution: it becomes an approval card. */
export function neverKindOf(kind: string): NeverKind | null {
  const k = typeof kind === "string" ? kind.trim().toLowerCase() : "";
  return (NEVER_FROM_HERE as readonly string[]).includes(k) ? (k as NeverKind) : null;
}

/** The most orders one «run» may touch unless the owner's choice for that kind says otherwise (the same number «مين بينفّذ» uses). */
// the same numbers «مين بينفّذ» already uses, so the owner's saved limit and this file never disagree
export const DEFAULT_MAX_ORDERS = DEFAULT_MAX_ITEMS;
export const HARD_MAX_ORDERS = MAX_ITEMS_LIMIT;

/** The answer of the «try» door: a key, a count, nothing else the site keeps. A field outside this list is dropped, never stored. */
export interface TryAnswer {
  kind: SolutionKind;
  /** the order system's number for the summary this came from (so the log can name it) */
  summaryRef: string;
  would_touch: number;
}

/** a number the order system hands out: starts with a letter, no run of 7 digits or more (that shape is a phone number, never a summary or an operation number) */
const KEY = /^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/;
const longDigits = (v: string) => /[0-9]{7,}/.test(v) || (v.match(/[0-9]/g)?.length ?? 0) >= 9;
const okKey = (v: unknown): v is string => typeof v === "string" && KEY.test(v) && !longDigits(v);

export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

/** Only these fields are ever read from a door's answer; ANY other field (nested or not, whatever its name) refuses the whole answer. The answer is never logged or stored as it came. */
const TRY_FIELDS = ["kind", "summaryRef", "would_touch"] as const;
const RUN_FIELDS = ["operation", "touched"] as const;
/** every own key (symbols and hidden ones too) is on the list, and each is a plain data property */
const strict = (o: Record<string, unknown>, allowed: readonly string[]) =>
  Reflect.ownKeys(o).every((k) => {
    if (typeof k !== "string" || !allowed.includes(k)) return false;
    const d = Object.getOwnPropertyDescriptor(o, k);
    return !!d && "value" in d && d.enumerable === true;
  });
const isCount = (v: unknown, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= max;
/** a plain object only: no inherited fields, no class instance, no proxy trick that hides keys */
const isObject = (raw: unknown): raw is Record<string, unknown> => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const proto = Object.getPrototypeOf(raw);
  return proto === Object.prototype || proto === null;
};

/** Reads the try answer: exactly its three fields, nothing else. A door that sends anything more (a customer's name, a list of orders…) is refused whole. */
export function parseTryAnswer(raw: unknown): Parsed<TryAnswer> {
  if (!isObject(raw)) return { ok: false, message: "جواب التجربة مش مفهوم" };
  if (!strict(raw, TRY_FIELDS)) return { ok: false, message: "جواب التجربة فيه حقول زيادة (ممكن بيان زبون) — انرفض كلو" };
  const { kind, summaryRef, would_touch } = raw;
  if (!isSolutionKind(kind)) return { ok: false, message: "نوع الحل مش معروف" };
  if (!okKey(summaryRef)) return { ok: false, message: "رقم الخلاصة مش صحيح" };
  if (!isCount(would_touch, 100_000)) return { ok: false, message: "عدد الطلبات مش صحيح" };
  return { ok: true, value: { kind, summaryRef, would_touch } };
}

/** The answer of the «run» door: the number of the operation (kept for the undo) and how many orders it touched — never more than the try said. */
export function parseRunAnswer(raw: unknown, tried: TryAnswer | number): Parsed<{ operation: string; touched: number }> {
  if (!isObject(raw)) return { ok: false, message: "جواب التنفيذ مش مفهوم" };
  if (!strict(raw, RUN_FIELDS)) return { ok: false, message: "جواب التنفيذ فيه حقول زيادة (ممكن بيان زبون) — انرفض كلو" };
  const ceiling = typeof tried === "number" ? tried : tried?.would_touch;
  if (!isCount(ceiling, 100_000)) return { ok: false, message: "حد التجربة مش صحيح" };
  const { operation, touched } = raw;
  if (!okKey(operation)) return { ok: false, message: "رقم العملية مش صحيح" };
  if (!isCount(touched, 100_000)) return { ok: false, message: "عدد الطلبات مش صحيح" };
  if (!(touched <= ceiling)) return { ok: false, message: "التنفيذ لمس طلبات أكتر من اللي قالتها التجربة — لازم تتراجع العملية ويتبلّغ المالك" };
  return { ok: true, value: { operation, touched } };
}

/** The owner's choice for a kind (the same words as «مين بينفّذ»): own = the site runs it; own_except = runs up to `maxItems`; suggest = a card waits for him. Read from saved settings, so it is checked, never trusted. */
export interface SolutionChoice {
  mode: string;
  maxItems?: unknown;
}

export type Verdict =
  | { act: "run"; reason: string; /** the most orders the run door may be told to touch */ ceiling: number }
  | { act: "ask"; reason: string }
  | { act: "refuse"; reason: string };

/** How old a try may be when the run is asked (ms): a try is about THIS moment's selection. */
export const TRY_MAX_AGE_MS = 10 * 60_000;

export interface VerdictInput {
  kind: string;
  /** the try answer as it was received: it is read again here, so a hand-built object cannot pass */
  tried: unknown;
  /** when the try answered, and now (ms) */
  triedAtMs: number | null;
  nowMs: number;
  /** the owner's saved choice for this kind; none = «بيقترح» (the safest) */
  choice: SolutionChoice | null;
  /** the order system's doors exist and the owner has put execution on the key: only the boolean `true` counts */
  doorsReady: boolean;
}

/**
 * What to do with a solution. Run needs: a kind the site knows, the doors ready (exactly `true`), a try that parses and was for THIS kind and is fresh, a count inside the limit, and the owner's choice for that kind
 * saying «لحاله» (or «لحاله إلا…» with a valid number). Everything else is a card for the owner, or a refusal with the reason in words. The model never decides this; the code does. A run carries a `ceiling`
 * (the try's count): the run door is told that number and the answer must not exceed it.
 */
export function solutionVerdict(i: VerdictInput): Verdict {
  try {
    return verdictOf(i);
  } catch {
    return { act: "refuse", reason: "جواب غير مفهوم من نظام الطلبات" };
  }
}

function verdictOf(i: VerdictInput): Verdict {
  const c0 = i.choice;
  const never = neverKindOf(i.kind);
  if (never) return { act: "ask", reason: `«${NEVER_WORDS[never]}» ما بتنفّذ من هون أبداً — بتصير بطاقة موافقة وإنت بتعملها بإيدك` };
  if (!isSolutionKind(i.kind)) return { act: "refuse", reason: "نوع الحل مش معروف" };
  if (i.doorsReady !== true) return { act: "ask", reason: "أبواب نظام الطلبات للتجربة والتنفيذ لسا مش جاهزة — الحل بيضل بطاقة بانتظارك" };
  if (i.tried === null || i.tried === undefined) return { act: "ask", reason: "لازم نجرّب أول: كم طلب رح يتأثّر" };
  const t = parseTryAnswer(i.tried);
  if (!t.ok) return { act: "refuse", reason: t.message };
  if (t.value.kind !== i.kind) return { act: "refuse", reason: "التجربة كانت لنوع تاني" };
  if (t.value.would_touch === 0) return { act: "refuse", reason: "ما في طلب رح يتأثّر" };
  if (i.triedAtMs === null || !Number.isFinite(i.triedAtMs) || !Number.isFinite(i.nowMs) || i.nowMs - i.triedAtMs < 0 || i.nowMs - i.triedAtMs > TRY_MAX_AGE_MS) return { act: "ask", reason: "التجربة قديمة — جرّب من جديد قبل التنفيذ" };
  const c = c0 && isObject(c0) ? { mode: c0.mode, maxItems: (c0 as SolutionChoice).maxItems } : null;
  let limit: number;
  if (c?.mode === "own") limit = HARD_MAX_ORDERS;
  else if (c?.mode === "own_except") {
    const m: unknown = c.maxItems;
    if (typeof m !== "number" || !Number.isSafeInteger(m) || m < 1 || m > HARD_MAX_ORDERS) return { act: "ask", reason: "حدّك لهالنوع مش واضح — الحل بيضل بطاقة بانتظارك" };
    limit = m;
  } else return { act: "ask", reason: "اختيارك لهالنوع «بيقترح» (أو ما انحفظ اختيار)" };
  if (!(t.value.would_touch <= limit)) return { act: "ask", reason: `رح يتأثّر ${t.value.would_touch} طلب، وحدّك ${limit}` };
  return { act: "run", reason: `اختيارك «لحاله» وعدد الطلبات ${t.value.would_touch} ضمن الحد`, ceiling: t.value.would_touch };
}

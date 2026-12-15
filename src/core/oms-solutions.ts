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
  return (NEVER_FROM_HERE as readonly string[]).includes(kind) ? (kind as NeverKind) : null;
}

/** The most orders one «run» may touch unless the owner's choice for that kind says otherwise (the same number «مين بينفّذ» uses). */
export const DEFAULT_MAX_ORDERS = 3;
export const HARD_MAX_ORDERS = 200;

/** The answer of the «try» door: a key, a count, nothing else the site keeps. A field outside this list is dropped, never stored. */
export interface TryAnswer {
  kind: SolutionKind;
  /** the order system's number for the summary this came from (so the log can name it) */
  summaryRef: string;
  would_touch: number;
}

const KEY = /^[A-Za-z0-9_.:-]{1,64}$/;
const FORBIDDEN_KEY = /name|phone|address|email|customer|mobile|tel|الاسم|هاتف|عنوان/i;

export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

/** Reads the try answer. A field that looks like customer data refuses the whole answer (the order system's door must not send one; if it does, the site does not keep it). */
export function parseTryAnswer(raw: unknown): Parsed<TryAnswer> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, message: "جواب التجربة مش مفهوم" };
  const o = raw as Record<string, unknown>;
  const bad = Object.keys(o).find((k) => FORBIDDEN_KEY.test(k));
  if (bad) return { ok: false, message: "جواب التجربة فيه بيان زبون — انرفض كلو" };
  if (!isSolutionKind(o.kind)) return { ok: false, message: "نوع الحل مش معروف" };
  if (typeof o.summaryRef !== "string" || !KEY.test(o.summaryRef)) return { ok: false, message: "رقم الخلاصة مش صحيح" };
  if (typeof o.would_touch !== "number" || !Number.isInteger(o.would_touch) || o.would_touch < 0 || o.would_touch > 100_000) return { ok: false, message: "عدد الطلبات مش صحيح" };
  return { ok: true, value: { kind: o.kind, summaryRef: o.summaryRef, would_touch: o.would_touch } };
}

/** The answer of the «run» door: the number of the operation, kept for the undo. */
export function parseRunAnswer(raw: unknown): Parsed<{ operation: string; touched: number }> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, message: "جواب التنفيذ مش مفهوم" };
  const o = raw as Record<string, unknown>;
  if (Object.keys(o).some((k) => FORBIDDEN_KEY.test(k))) return { ok: false, message: "جواب التنفيذ فيه بيان زبون — انرفض كلو" };
  if (typeof o.operation !== "string" || !KEY.test(o.operation)) return { ok: false, message: "رقم العملية مش صحيح" };
  if (typeof o.touched !== "number" || !Number.isInteger(o.touched) || o.touched < 0) return { ok: false, message: "عدد الطلبات مش صحيح" };
  return { ok: true, value: { operation: o.operation, touched: o.touched } };
}

/** The owner's choice for a kind (the same words as «مين بينفّذ»): own = the site runs it; own_except = runs up to `maxItems`; suggest = a card waits for him. */
export interface SolutionChoice {
  mode: "own" | "own_except" | "suggest";
  maxItems?: number;
}

export type Verdict =
  | { act: "run"; reason: string }
  | { act: "ask"; reason: string }
  | { act: "refuse"; reason: string };

export interface VerdictInput {
  kind: string;
  /** the try answer, already parsed (null = the try door did not answer or was never called) */
  tried: TryAnswer | null;
  /** the owner's saved choice for this kind; none = «بيقترح» (the safest) */
  choice: SolutionChoice | null;
  /** the order system's doors exist and the owner has put execution on the key */
  doorsReady: boolean;
}

/**
 * What to do with a solution. Run needs: a kind the site knows, the doors ready, a try that answered for THIS kind, a count inside the limit, and the owner's choice for that kind to say so.
 * Everything else is a card for the owner, or a refusal with the reason in words. The model never decides this; the code does.
 */
export function solutionVerdict(i: VerdictInput): Verdict {
  const never = neverKindOf(i.kind);
  if (never) return { act: "ask", reason: `«${NEVER_WORDS[never]}» ما بتنفّذ من هون أبداً — بتصير بطاقة موافقة وإنت بتعملها بإيدك` };
  if (!isSolutionKind(i.kind)) return { act: "refuse", reason: "نوع الحل مش معروف" };
  if (!i.doorsReady) return { act: "ask", reason: "أبواب نظام الطلبات للتجربة والتنفيذ لسا مش جاهزة — الحل بيضل بطاقة بانتظارك" };
  if (!i.tried) return { act: "ask", reason: "لازم نجرّب أول: كم طلب رح يتأثّر" };
  if (i.tried.kind !== i.kind) return { act: "refuse", reason: "التجربة كانت لنوع تاني" };
  if (i.tried.would_touch === 0) return { act: "refuse", reason: "ما في طلب رح يتأثّر" };
  const choice = i.choice ?? { mode: "suggest" as const };
  if (choice.mode === "suggest") return { act: "ask", reason: "اختيارك لهالنوع «بيقترح»" };
  const limit = choice.mode === "own_except" ? Math.min(choice.maxItems ?? DEFAULT_MAX_ORDERS, HARD_MAX_ORDERS) : HARD_MAX_ORDERS;
  if (i.tried.would_touch > limit) return { act: "ask", reason: `رح يتأثّر ${i.tried.would_touch} طلب، وحدّك ${limit}` };
  return { act: "run", reason: `اختيارك «لحاله» وعدد الطلبات ${i.tried.would_touch} ضمن الحد` };
}

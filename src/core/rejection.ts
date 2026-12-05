/**
 * WHY AN ORDER WAS REFUSED (D218) — pure. The OMS makes the staff give a reason when an order is rejected (`rejectionReason`, a code from a fixed list) and, after shipping, why it failed or came back. The site keeps ONLY the code
 * (never the free-text note: it can hold a customer's words) and splits every refused order by WHO it points at, in four sources:
 *
 *   ad          the ad brought a bad order (fake, duplicate, wrong number)
 *   offer       the offer or the confirmation call (changed his mind, does not want it, the price, no answer, no answer to a win-back)
 *   shipping    the delivery side (outside the coverage, out of stock, failed delivery, returned)
 *   unspecified any other reason, or none given
 *
 * The code → source table is a RULE the owner can change from the settings (`rejection.rules`), not a constant in the code: these are only the starting values. Nothing here reads a database or a customer.
 */

export const REJECTION_SOURCES = ["ad", "offer", "shipping", "unspecified"] as const;
export type RejectionSource = (typeof REJECTION_SOURCES)[number];

/** the four words the owner reads */
export const SOURCE_AR: Record<RejectionSource, string> = { ad: "الإعلان", offer: "العرض والتأكيد", shipping: "الشحن", unspecified: "غير محدد" };

/** one sentence each: what the source means, as the settings and the «ليش؟» say it */
export const SOURCE_MEANING: Record<RejectionSource, string> = {
  ad: "الإعلان جاب طلب ما ينفع: وهمي أو مكرر أو رقمه غلط",
  offer: "الزبون ما اقتنع بالعرض أو بالتأكيد: غيّر رأيه أو ما بدّه أو السعر أو ما ردّ",
  shipping: "المشكلة بالشحن: برّا التغطية أو المخزون خلص أو فشل التوصيل أو رجع",
  unspecified: "سبب آخر أو ما انكتب سبب",
};

/** the starting table: a code → its source. The owner's saved table is laid over it (`rulesFrom`). */
export const DEFAULT_REJECTION_RULES: Record<string, RejectionSource> = {
  FAKE_ORDER: "ad",
  DUPLICATE_ORDER: "ad",
  WRONG_NUMBER: "ad",
  CUSTOMER_CHANGED_MIND: "offer",
  CUSTOMER_DOES_NOT_WANT_PRODUCT: "offer",
  PRICE_TOO_HIGH: "offer",
  NO_ANSWER: "offer",
  WINBACK_NO_ANSWER: "offer",
  // D220: reasons the OMS really holds that the first list did not know
  FOUND_CHEAPER_ELSEWHERE: "offer",
  NO_ANSWER_3_ATTEMPTS: "offer",
  NO_ANSWER_5_ATTEMPTS: "offer",
  MODERATOR_DATA_ERROR: "offer",
  OUT_OF_SERVICE_AREA: "shipping",
  OUT_OF_STOCK: "shipping",
  FAILED_DELIVERY: "shipping",
  RETURNED: "shipping",
  CANCELLED: "unspecified",
  OTHER: "unspecified",
  UNKNOWN: "unspecified",
  // the OMS's return reasons: listed so the owner can classify them (they start in «غير محدد», as any code the table does not know)
  CUSTOMER_REFUSED: "unspecified",
  DAMAGED_PRODUCT: "unspecified",
  WRONG_PRODUCT: "unspecified",
  CUSTOMER_REQUEST: "unspecified",
};

/** the words of each code (a code the site has no words for is shown as the owner's table spells it) */
export const REASON_AR: Record<string, string> = {
  FAKE_ORDER: "طلب وهمي",
  DUPLICATE_ORDER: "طلب مكرر",
  WRONG_NUMBER: "رقم غلط",
  CUSTOMER_CHANGED_MIND: "غيّر رأيه",
  CUSTOMER_DOES_NOT_WANT_PRODUCT: "ما بدّه المنتج",
  PRICE_TOO_HIGH: "السعر غالي",
  NO_ANSWER: "ما ردّ",
  WINBACK_NO_ANSWER: "استرجاع بلا رد",
  OUT_OF_SERVICE_AREA: "برّا التغطية",
  OUT_OF_STOCK: "المخزون خلص",
  FAILED_DELIVERY: "فشل التوصيل",
  RETURNED: "مرتجع",
  CANCELLED: "ملغي",
  OTHER: "سبب آخر",
  UNKNOWN: "بلا سبب مسجّل",
  FOUND_CHEAPER_ELSEWHERE: "لقى أرخص بمكان تاني",
  NO_ANSWER_3_ATTEMPTS: "ما ردّ بعد 3 محاولات",
  NO_ANSWER_5_ATTEMPTS: "ما ردّ بعد 5 محاولات",
  MODERATOR_DATA_ERROR: "غلط ببيانات الطلب من الموظف",
  CUSTOMER_REFUSED: "الزبون رفض الاستلام",
  DAMAGED_PRODUCT: "المنتج تالف",
  WRONG_PRODUCT: "منتج غلط",
  CUSTOMER_REQUEST: "بطلب الزبون",
};

/** the order of the codes on the settings screen */
export const REASON_ORDER = Object.keys(DEFAULT_REJECTION_RULES);

export const reasonWords = (code: string): string => REASON_AR[code] ?? code;

/**
 * A code the way the OMS spells it (its own pattern is `^[A-Z][A-Z0-9_]{0,63}$`: the list is NOT closed — `NO_ANSWER_3_ATTEMPTS` has a digit): upper-case letters, digits and underscores, starting with a letter, 2–64 characters.
 * A run of five digits or more is a number, not a code, so it is never kept.
 */
export const REASON_CODE_RE = /^(?!.*[0-9]{5})[A-Z][A-Z0-9_]{1,63}$/;

/** What may be read as a code before it is upper-cased: letters, digits and underscores, starting with a letter — a space means it is a sentence, and a number starts with a digit. */
const CODE_SHAPE = /^[A-Za-z][A-Za-z0-9_]{1,63}$/;

/** What the pull keeps of a reason: the code, normalised, or null. Never a free text. */
export function cleanReasonCode(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (!CODE_SHAPE.test(t)) return null;
  const c = t.toUpperCase();
  return REASON_CODE_RE.test(c) ? c : null;
}

export type RejectionRules = Record<string, RejectionSource>;

const isSource = (v: unknown): v is RejectionSource => typeof v === "string" && (REJECTION_SOURCES as readonly string[]).includes(v);

/** The table in force: the starting one with the owner's saved choices over it (a wrong value or a wrong code in the saved table is ignored, never an error). */
export function rulesFrom(saved: unknown): RejectionRules {
  const out: RejectionRules = { ...DEFAULT_REJECTION_RULES };
  if (saved && typeof saved === "object" && !Array.isArray(saved)) {
    for (const [code, source] of Object.entries(saved as Record<string, unknown>)) {
      const c = cleanReasonCode(code);
      if (c && isSource(source)) out[c] = source;
    }
  }
  return out;
}

/** A code the table does not know belongs to «غير محدد» — never to a guess. */
export const sourceOf = (code: string | null | undefined, rules: RejectionRules): RejectionSource => (code && rules[code]) || "unspecified";

export interface RefusalInput {
  status: string;
  rejectionReason?: string | null;
  returnReason?: string | null;
}

export interface Refusal {
  code: string;
  source: RejectionSource;
}

/**
 * The refusal an order stands for, or null when it was not refused: a canceled order is read by its `rejectionReason` (no reason = «بلا سبب مسجّل» → غير محدد); an order that came back is read by its `returnReason`
 * (none given = «مرتجع» → the shipping). Every other status is not a refusal.
 */
export function refusalOf(o: RefusalInput, rules: RejectionRules): Refusal | null {
  if (o.status === "canceled") {
    const code = cleanReasonCode(o.rejectionReason) ?? "UNKNOWN";
    return { code, source: sourceOf(code, rules) };
  }
  if (o.status === "returned") {
    const code = cleanReasonCode(o.returnReason) ?? cleanReasonCode(o.rejectionReason) ?? "RETURNED";
    return { code, source: sourceOf(code, rules) };
  }
  return null;
}

export type RefusalSplit = Record<RejectionSource, number | null>;

/** Adds a number that may be missing: missing + missing stays missing, never zero. */
export const addCount = (a: number | null, b: number | null): number | null => (a === null && b === null ? null : (a ?? 0) + (b ?? 0));

/** The line under the confirmation rate: «مرفوض: الإعلان 12 · العرض والتأكيد 30 · الشحن 8 · غير محدد 5». Null when nothing is known or nothing was refused. */
export function refusalLine(split: Partial<Record<RejectionSource, number | null | undefined>>): string | null {
  const parts = REJECTION_SOURCES.filter((s) => (split[s] ?? 0) > 0).map((s) => `${SOURCE_AR[s]} ${split[s]}`);
  return parts.length ? `سبب الرفض: ${parts.join(" · ")}` : null;
}

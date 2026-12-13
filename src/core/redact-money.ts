/**
 * NO MONEY WITHOUT `money.view` (docs/rebuild/05-permissions.md §3): a profit, a margin, a product's cost or a break-even point is not sent to the browser
 * at all for a role that lacks the capability — the filter runs on the SERVER over the view model, it is not a screen that hides a number it already received.
 * Pure. A hidden number becomes `null` («—» on the screen, never a made-up zero); the spend, the orders and the cost per order stay (they are the ads' own numbers).
 */
const MONEY_KEY = /profit|margin|break_?even|unit_?cost|cogs|cost_?price/i;

export const isMoneyKey = (k: string): boolean => MONEY_KEY.test(k);

export function stripMoney<T>(v: T): T {
  if (Array.isArray(v)) return v.map((x) => stripMoney(x)) as unknown as T;
  if (v && typeof v === "object" && !(v instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = isMoneyKey(k) && (typeof x === "number" || x === null || typeof x === "string") ? null : stripMoney(x);
    return out as T;
  }
  return v;
}

/**
 * MONEY IN SENTENCES (the Coordinator's decision, 13/12): a run's report, summary and cards are free text, so a profit, a spend, a cost or a price can sit in them as a figure. For a role without
 * `money.view` every sentence that holds a figure AND a money word is left out (never a number blanked inside a sentence: a half sentence says more than none). A line is split into
 * sentences at «. ! ؟ ? ؛»; a line break ends one too. Pure: the same rule for the report page, the board, the run page and the timeline.
 */
const MONEY_WORD = /صرف|مصروف|مصاريف|تكلف|كلفة|ربح|أرباح|ارباح|خسار|سعر|أسعار|اسعار|مصاري|ميزاني|إيراد|ايراد|عمول|دولار|دينار|ليرة|ريال|درهم|\$|€|usd|jod|sar|aed|eur|spend|spent|cost|profit|margin|price|revenue|roas|cpa|cpm|cpc|budget|break-?even/i;
const FIGURE = /[0-9\u0660-\u0669\u06F0-\u06F9]/;
const hasMoneyFigure = (sentence: string): boolean => FIGURE.test(sentence) && MONEY_WORD.test(sentence);

/** The text without the sentences that hold a money figure; null when nothing is left (the screen says «—», never an empty line). */
export function redactMoneyText(text: string | null | undefined): string | null {
  if (text == null) return null;
  const kept = text
    .split(/\r?\n/)
    .map((line) =>
      line
        .split(/(?<=[.!؟?؛])\s+/)
        .filter((sentence) => !hasMoneyFigure(sentence))
        .join(" ")
        .trim(),
    );
  // a paragraph break stays where it was; lines that lost everything go
  const out = kept.filter((l, i) => l || (text.split(/\r?\n/)[i] ?? "").trim() === "").join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return out || null;
}

/** A value that is a figure with a money label: the value goes (null → «—»), the label may stay. */
export const moneyFact = (label: string, value: string | null): boolean => value !== null && FIGURE.test(value) && (MONEY_WORD.test(label) || MONEY_WORD.test(value));

/**
 * NO MONEY WITHOUT `money.view` (docs/rebuild/05-permissions.md §3): a profit, a margin, a product's cost or a break-even point is not sent to the browser
 * at all for a role that lacks the capability — the filter runs on the SERVER over the view model, it is not a screen that hides a number it already received.
 * Pure. A hidden number becomes `null` («—» on the screen, never a made-up zero). The KEYS this file hides are profit, margin, break-even and unit cost; the spend and the orders are the ads' own numbers and
 * stay as numbers, but a SENTENCE with a spend, a cost or a price figure is left out of a run's text for a role without `money.view` (`redactMoneyText`, D268).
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
 * MONEY IN SENTENCES (the Coordinator's decision, 13/12, D268): a run's report, summary, notes and cards are free text, so a profit, a spend, a cost or a price can sit in them as a figure.
 * For a role without `money.view` every sentence that holds a figure AND a money word is left out (never a number blanked inside a sentence: a half sentence says more than none). A line is split
 * into sentences at «. ! ؟ ? ؛»; a line break ends one too; a line that is only a money word followed by a line that is only a figure (a table written one cell per line) goes together.
 * BEST EFFORT, by a word list in Arabic and English (the marks of the voice, the shadda and the stretch are ignored before matching): a text with a figure and no clear money word is kept.
 * Pure: the same rule for the report page, the board, the run page, the timeline, the home and the assistant.
 */
const MONEY_AR = /صرف|مصروف|مصاريف|تكلف|تكاليف|كلفة|ربح|أرباح|ارباح|خسار|سعر|أسعار|اسعار|ثمن|مصاري|ميزاني|إيراد|ايراد|عائد|هامش|التعادل|نقطة تعادل|إنفاق|انفاق|أنفق|انفق|مبيعات|عمولة|عمولات|مبلغ|دولار|دينار|ليرة|ريال|درهم|\$|€/;
/** the short Latin words stand alone («costume», «Europe», «Android» are not money) */
const MONEY_EN = /(?<![a-z])(?:jd|usd|jod|sar|aed|eur|dollars?|dinars?|spend|spent|cost|profit|margin|price|revenue|income|earned|earnings|paid|fees?|sales|roas|roi|cpa|cpm|cpc|budget|break-?even)s?(?![a-z])/i;
const MONEY_WORD = { test: (t: string): boolean => MONEY_AR.test(t) || MONEY_EN.test(t) };
const FIGURE = /[0-9\u0660-\u0669\u06F0-\u06F9]/;
/** the marks of the voice and the stretch: «تكلّف» is «تكلف» */
const plain = (s: string): string => s.replace(/[\u064B-\u065F\u0670\u0640]/g, "");
const hasMoneyFigure = (sentence: string): boolean => FIGURE.test(sentence) && MONEY_WORD.test(plain(sentence));
const hasMoneyWord = (line: string): boolean => MONEY_WORD.test(plain(line));
/** a line that is only a number (a table cell): digits, signs, a unit, nothing to read */
const onlyFigure = (line: string): boolean => FIGURE.test(line) && !/[\p{L}]{3,}/u.test(line.replace(/usd|jod|sar|aed|eur|jd/gi, ""));

/** The text without the sentences that hold a money figure; null when nothing is left (the screen says «—», never an empty line). */
export function redactMoneyText(text: string | null | undefined): string | null {
  if (text == null) return null;
  text = text.normalize("NFKC"); // full-width digits and letters are the plain ones
  if (!FIGURE.test(text)) return text.trim() || null; // no figure: nothing to leave out
  const lines = text.split(/\r?\n/);
  // a label with its figure on the next line (a table, one cell per line): both go
  const gone = new Set<number>();
  lines.forEach((l, i) => {
    if (FIGURE.test(l) || !hasMoneyWord(l)) return;
    let n = i + 1;
    while (n < lines.length && (lines[n] ?? "").trim() === "") n++; // a blank line between the label and its figure
    if (onlyFigure(lines[n] ?? "")) {
      gone.add(i);
      gone.add(n);
    }
  });
  const kept = lines.map((line, i) =>
    gone.has(i)
      ? ""
      : line
          .split(/(?<=[.!؟?؛])\s+/)
          .filter((sentence) => !hasMoneyFigure(sentence))
          .join(" ")
          .trim(),
  );
  // a paragraph break stays where it was; a line that lost everything goes
  const out = kept.filter((l, i) => l || (!gone.has(i) && (lines[i] ?? "").trim() === "")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return out || null;
}

/** A value that is a figure with a money label: the value goes (null → «—»), the label may stay. */
export const moneyFact = (label: string, value: string | null): boolean => value !== null && FIGURE.test(value) && (hasMoneyWord(label) || hasMoneyWord(value));

/** The keys that hold a sentence of a run (`summary`, a step's `note`/`error`/`proof`, a card's `changed`…): what `stripMoneyText` reads. */
const TEXT_KEYS = new Set(["summary", "detail", "note", "error", "proof", "report", "changed", "text"]);

/** a `detail` reads «فشل — <summary>»: the status word stays, only what follows the dash is run text */
function textOf(key: string, x: string): string {
  const at = key === "detail" ? x.indexOf(" — ") : -1;
  if (at < 0) return redactMoneyText(x) ?? "";
  const rest = redactMoneyText(x.slice(at + 3));
  return rest ? `${x.slice(0, at)} — ${rest}` : x.slice(0, at);
}

/** The view model with the money sentences left out of every run text in it (by key, deep): the same net as `stripMoney` but for sentences. */
export function stripMoneyText<T>(v: T): T {
  if (Array.isArray(v)) return v.map((x) => stripMoneyText(x)) as unknown as T;
  if (v && typeof v === "object" && !(v instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = TEXT_KEYS.has(k) && typeof x === "string" ? textOf(k, x) : stripMoneyText(x);
    return out as T;
  }
  return v;
}

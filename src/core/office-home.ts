/**
 * «الرئيسية» (v7 · step 8): the pure parts of the home's sections — how many decision cards the section draws, the line that counts the rest, the line for the results that wait, and
 * today in one line. No database here: the page reads, this decides the words.
 */

/** How many decision cards «بانتظار قرارك» draws on the home (a constant, in the order the section already uses); the rest are counted behind one «شوف الكل». */
export const HOME_DECISIONS = 5;

/** The cards to draw and how many are left behind «شوف الكل»: the count the site knows wins over the length of what was read (the read is capped). */
export function splitDecisions<T>(items: readonly T[], count: number, shown = HOME_DECISIONS): { shown: T[]; more: number } {
  const cards = items.slice(0, shown);
  return { shown: cards, more: Math.max(0, Math.max(count, items.length) - cards.length) };
}

/** «شوف الكل (N)» — the link under the cards; N is the whole number waiting. */
export const seeAllWords = (total: number): string => `شوف الكل (${total})`;

/** The one line at the end of the section for result cards that wait for an answer; null (not drawn) when nothing waits or the count is not known yet. Never «0». */
export function resultsWaitingLine(n: number | null): string | null {
  if (n === null || !Number.isFinite(n) || n <= 0) return null;
  return n === 1 ? "نتيجة وحدة بانتظار قرارك" : `${n} نتيجة بانتظار قرارك`;
}

/** Today in one line: how many moments are still to come and the first of them. null when nothing is coming (the line is not drawn, not «0»). */
export function todayLine(upcoming: { total: number; lines: readonly { time: string; name: string }[] }): string | null {
  const first = upcoming.lines[0];
  if (!first || upcoming.total <= 0) return null;
  return upcoming.total === 1 ? `اليوم بعد: «${first.name}» الساعة ${first.time}` : `اليوم بعد: ${upcoming.total} شغلات، أولها «${first.name}» الساعة ${first.time}`;
}

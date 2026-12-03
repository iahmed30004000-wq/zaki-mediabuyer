/**
 * LEGO · L15 — THE RULES AT RUN TIME: what the site can enforce by itself while it drives a run. Pure: which rule words a piece falls under, what a broken rule's «وإذا انكسرت» means for the run, and the three checks —
 * the time window (hold, and release when it opens), the shape of a message (no customer data, what a rule says it must hold, a mention alone on the last line), and «ممنوع يتكرر» inside a period.
 * `src/core/sentence-rules.ts` holds the rule grammar and the small checks this builds on; the server (`src/server/run-rules.ts`) applies what is decided here.
 */
import { refuseIfPrivate } from "./refuse-private";
import { itemKey, type Item } from "./run-bag";
import { messageViolations, scopeApplies, timeAllows, valuesOf, type RuleLike, type TaskRef } from "./sentence-rules";

/** The words of a «{what} بس {window}» rule a piece falls under (pieces that touch nobody and nothing are in none). */
export const TIME_WHAT: Readonly<Record<string, string>> = {
  approve: "أي قطعة بدها موافقتي",
  msg: "الرسائل للفريق",
  hand: "الرسائل للفريق",
  ask: "الرسائل للفريق",
  remind: "الرسائل للفريق",
  post: "النشر على الصفحات",
  publish: "النشر على الصفحات",
  act: "تغييرات الحملات",
  actif: "تغييرات الحملات",
};
/** The target words a «لازم {target} …» rule uses for a piece that sends words. */
export const MESSAGE_TARGET: Readonly<Record<string, string>> = { msg: "كل رسالة", hand: "كل رسالة", ask: "كل رسالة", remind: "كل رسالة", draft: "كل رسالة", post: "كل منشور", publish: "كل منشور" };

export type Breach = "hold" | "skip" | "stop" | "ask" | "notify" | "rephrase";

/** What a broken rule does to the run. Without «وإذا انكسرت» the safe thing is to hold (a window) or stop (the rest). */
export function breachOf(then: string | null | undefined, fallback: Breach): Breach {
  switch (then) {
    case "أجّله للوقت المسموح":
    case "صلّحه لحالك":
      return fallback === "stop" ? "stop" : "hold";
    case "ارفضه وكمّل":
    case "كمّل من غيره":
      return "skip";
    case "وقّف وارجع لـClaude":
      return "stop";
    case "اسألني":
      return "ask";
    case "نبّهني بس":
      return "notify";
    case "بدّل الصياغة":
      return "rephrase";
    default:
      return fallback;
  }
}

export interface RunCheck {
  ok: boolean;
  /** the rule that said no, as a sentence */
  rule?: RuleLike;
  /** what to do about it */
  breach?: Breach;
  /** a word for the run's line: why */
  why?: string;
  /** a window: when it opens (HH:MM, Amman) */
  opensAt?: string;
}

const norm = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** The time window for a piece: allowed now, or held until it opens. */
export function checkTime(rules: readonly RuleLike[], piece: string, now: Date, task: TaskRef): RunCheck {
  const what = TIME_WHAT[piece];
  if (!what) return { ok: true };
  const r = timeAllows(rules, what, now, task);
  if (r.ok) return { ok: true };
  return { ok: false, rule: r.rule, breach: breachOf(r.rule.then, "hold"), opensAt: r.opensAt, why: `${what} بس ${valuesOf(r.rule.segs).window ?? ""} — بتكمّل الساعة ${r.opensAt}` };
}

/** A message as it is about to go: no customer data; what a «لازم …» rule says it must hold; a mention (if the piece names one) alone on the last line. */
export function checkMessage(text: string, rules: readonly RuleLike[], piece: string, task: TaskRef, mention?: string | readonly string[] | null): RunCheck {
  const priv = refuseIfPrivate(text);
  if (priv) return { ok: false, breach: "stop", why: priv };
  const target = MESSAGE_TARGET[piece];
  if (target) {
    const broken = messageViolations(text, rules, target, task)[0];
    if (broken) return { ok: false, rule: broken, breach: breachOf(broken.then, "rephrase"), why: `الرسالة ما حققت القاعدة` };
  }
  const names = typeof mention === "string" ? [mention] : (mention ?? []);
  if (names.length && !names.some((m) => alone(text, m))) return { ok: false, breach: "rephrase", why: `المنشن «${names[0]}» لازم يكون لحاله بآخر سطر` };
  return { ok: true };
}

/** Is the mention alone on the last line (and not anywhere else)? */
export function alone(text: string, mention: string): boolean {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
  const m = mention.trim();
  return lines.length > 0 && lines[lines.length - 1] === m && !lines.slice(0, -1).some((l) => l.includes(m));
}

const PERIOD_MS: Record<string, number> = { ساعة: 3_600_000, يوم: 86_400_000, أسبوع: 7 * 86_400_000, شهر: 30 * 86_400_000 };

export interface Repeat {
  rule: RuleLike;
  /** the items that were already done inside the period */
  items: Item[];
  keep: Item[];
  breach: Breach;
}

/**
 * «ممنوع يتكرر {نفس …} خلال {period}»: the items whose own key appears in `history` (moments each was done) inside the period. `history` maps an item key to the moments. The check does not read what kind of thing it is: a rule on «نفس المنتج»
 * is about the keys the run carries, and a run carries one kind of thing.
 */
export function checkRepeats(items: readonly Item[], history: ReadonlyMap<string, readonly Date[]>, rules: readonly RuleLike[], now: Date, task: TaskRef): Repeat | null {
  for (const r of rules) {
    if (r.kind !== "once" || !r.enabled || !scopeApplies(r.scope, task)) continue;
    const span = PERIOD_MS[norm(valuesOf(r.segs).period)] ?? PERIOD_MS["يوم"]!;
    const again: Item[] = [];
    const keep: Item[] = [];
    for (const i of items) {
      const was = history.get(itemKey(i)) ?? [];
      (was.some((d) => now.getTime() - d.getTime() < span && d.getTime() <= now.getTime()) ? again : keep).push(i);
    }
    if (again.length) return { rule: r, items: again, keep, breach: breachOf(r.then, "skip") };
  }
  return null;
}

export const BREACH_WORDS: Readonly<Record<Breach, string>> = { hold: "اتأجّلت للوقت المسموح", skip: "اتخطّت وكمّلنا", stop: "وقفت ورجعت لـClaude", ask: "سألنا المالك", notify: "نبّهنا المالك وكمّلنا", rephrase: "رجعت لـClaude يبدّل الصياغة" };

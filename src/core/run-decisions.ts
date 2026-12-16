/**
 * «شو عملت الجولة» (D341): the decisions the site's own rules made while a run was going, as one tidy table — what it did, to whom (group · product · video number), by which rule and why. Pure: the window, the words and the sorting.
 * The decisions are the rows the rules wrote (`RuleRun`); nothing here is worked out again, and no number is added.
 */
import { adVideo } from "./bank-table";

/** what each recorded action means in the owner's words (an action not in the list keeps its own word, never a guess) */
export const ACTION_AR: Record<string, string> = {
  pause: "وقف",
  reduce: "نزّل الميزانية",
  request: "طلب موافقة",
  alarm: "نبّه (حساب يدوي)",
  shown: "عرض بس",
  scale: "كبّر",
  raise: "كبّر الميزانية",
  replace: "عمل مجموعة بديلة",
  replace_trial: "جرّب مجموعة بديلة (بلا إرسال)",
  alert: "نبّه",
  create: "بنى",
};
/** how heavy an action is, for the order of the table: what changed something first, what only said something last */
const WEIGHT: Record<string, number> = { pause: 0, reduce: 1, scale: 2, raise: 2, replace: 3, replace_trial: 3, create: 3, request: 4, alarm: 5, alert: 5, shown: 6 };
/** the colour of each (a stop red, a raise or a build green, a thing that waits or only says something quiet): the screen reads this */
export const ACTION_TONE: Record<string, "danger" | "warn" | "ok" | "info" | "neutral"> = { pause: "danger", reduce: "warn", scale: "ok", raise: "ok", replace: "ok", replace_trial: "info", create: "ok", request: "info", alarm: "warn", alert: "warn", shown: "neutral" };

export const LEVEL_AR: Record<string, string> = { campaign: "حملة", adset: "مجموعة", ad: "إعلان" };

/** a run's window: from a little before it started to a little after it ended (a run with no end is read for three hours) */
export const WINDOW_BEFORE_MS = 5 * 60_000;
export const WINDOW_AFTER_MS = 5 * 60_000;
export const OPEN_RUN_MS = 3 * 3_600_000;
export function windowOf(startedAt: Date, finishedAt: Date | null): { from: Date; to: Date } {
  return { from: new Date(startedAt.getTime() - WINDOW_BEFORE_MS), to: new Date((finishedAt ?? new Date(startedAt.getTime() + OPEN_RUN_MS)).getTime() + WINDOW_AFTER_MS) };
}

export interface RuleRunIn {
  id: string;
  rule: string;
  level: string;
  targetId: string;
  action: string;
  alertOnly: boolean;
  sentence: string;
  createdAt: Date;
}
export interface Named {
  name: string;
  /** the product's code when the object's name says one */
  product: string | null;
}

export interface DecisionRow {
  id: string;
  action: string;
  actionWord: string;
  /** the rule went through (a ChangeSet was made) and was not only told */
  proposed: boolean;
  level: string;
  levelWord: string;
  /** «مجموعة · BROAD_…» — the name as Meta has it (or «—» when the object is not known here) */
  name: string;
  product: string | null;
  /** «V183» when the name carries a video */
  video: string | null;
  ruleKey: string;
  ruleTitle: string;
  why: string;
  at: string;
}

/** The rows of the table: sorted by what they did (a stop before a scale before a note), then by who they were about, so the same group stays together. */
export function decisionRows(runs: readonly RuleRunIn[], names: ReadonlyMap<string, Named>, titleOf: (rule: string) => string | undefined): DecisionRow[] {
  return runs
    .map((r): DecisionRow => {
      const n = names.get(`${r.level}|${r.targetId}`);
      // only an AD carries a video: an ad set's «…_v1» is the version of its name, not a video
      const v = r.level === "ad" ? adVideo(n?.name) : null;
      return {
        id: r.id,
        action: r.action,
        actionWord: ACTION_AR[r.action] ?? r.action,
        proposed: !r.alertOnly,
        level: r.level,
        levelWord: LEVEL_AR[r.level] ?? r.level,
        name: n?.name ?? "—",
        product: n?.product ?? v?.product ?? null,
        video: v ? `V${v.number}` : null,
        ruleKey: r.rule,
        ruleTitle: titleOf(r.rule) ?? r.rule,
        why: r.sentence,
        at: r.createdAt.toISOString(),
      };
    })
    .sort((a, b) => (WEIGHT[a.action] ?? 9) - (WEIGHT[b.action] ?? 9) || a.name.localeCompare(b.name) || a.at.localeCompare(b.at));
}

/** how many of each action, for the line above the table («وقف 3 · كبّر 2 · عرض بس 5») */
export function countsOf(rows: readonly DecisionRow[]): { action: string; word: string; n: number }[] {
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.action, (by.get(r.action) ?? 0) + 1);
  return [...by.entries()].sort((a, b) => (WEIGHT[a[0]] ?? 9) - (WEIGHT[b[0]] ?? 9)).map(([action, n]) => ({ action, word: ACTION_AR[action] ?? action, n }));
}

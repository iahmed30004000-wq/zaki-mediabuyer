/**
 * THE GUARD OF THE SHEET (D221) — pure. An ACTIVE task (switched on, not finished, not put away) is saved only with its sheet written: what it is (the description), its rules — with the line «المتصفح:» that says which browser
 * works it —, where its result goes (a Telegram topic), how long it should take, at least one step that runs, and — when a step puts its result in a sheet — the file and tab of that sheet (D222). Anything missing is said in the owner's words, one item each. The same function answers the screen (the badge
 * «ورقة ناقصة»), the site's own save and `push_jobs` (`gaps`), so they never disagree. D209's guard (`task-gaps.ts`) is about the STEPS of a task; this one is about its SHEET. Nothing here reads a database or changes a task.
 */
import { sumExpectedMin } from "./job-sheet";
import { sheetTargetGap } from "./sheet-target";
import type { WfGraph } from "./workflow";

export type SheetItem = "description" | "rules" | "browser" | "topic" | "minutes" | "steps" | "sheet";

export interface SheetMissing {
  item: SheetItem;
  /** one phrase: «الوصف» · «سطر «المتصفح:» بالقواعد» */
  text: string;
}

export interface SheetFacts {
  description?: string | null;
  rules?: string | null;
  resultTopic?: string | null;
  expectedMin?: number | null;
  graph?: Pick<WfGraph, "nodes"> | null;
  /** D222: the countries of the task and the file+tab of the sheet its result goes to (one entry for each country) */
  countries?: readonly string[] | null;
  sheetTargets?: unknown;
}

/** D222: does a step of the task put its result in a sheet (an enabled step whose result goes to «شيت»)? Only then the sheet's file and tab are asked for. */
export const writesToSheet = (g: Pick<WfGraph, "nodes"> | null | undefined): boolean => !!g && g.nodes.some((n) => !n.disabled && n.resultTo?.kind === "sheet");

/** the line of the rules that names the browser: «المتصفح: كروم — حساب الميديا باير» (some words must follow the colon) */
export const BROWSER_LINE = /^\s*المتصفح\s*[:：]\s*\S/m;

const written = (s: string | null | undefined): boolean => typeof s === "string" && s.trim().length > 0;

/** What the sheet lacks, in a fixed order. «المدة المتوقعة» is the task's own minutes or, failing that, the minutes of its steps added up by code. */
export function sheetMissing(f: SheetFacts): SheetMissing[] {
  const out: SheetMissing[] = [];
  if (!written(f.description)) out.push({ item: "description", text: "الوصف" });
  if (!written(f.rules)) out.push({ item: "rules", text: "القواعد" });
  else if (!BROWSER_LINE.test(f.rules!)) out.push({ item: "browser", text: "سطر «المتصفح:» بالقواعد" });
  if (!written(f.resultTopic)) out.push({ item: "topic", text: "توبيك النتيجة" });
  const own = typeof f.expectedMin === "number" && f.expectedMin > 0;
  const steps = f.graph ? f.graph.nodes.filter((n) => n.type !== "trigger" && !n.disabled).length : 0;
  if (!own && !(f.graph && (sumExpectedMin(f.graph as WfGraph).sum ?? 0) > 0)) out.push({ item: "minutes", text: "المدة المتوقعة" });
  if (steps === 0) out.push({ item: "steps", text: "ولا خطوة" });
  // D222: a task whose result is written in a sheet says WHICH file and tab — for each of its countries
  if (writesToSheet(f.graph)) {
    const gap = sheetTargetGap(f.countries, f.sheetTargets);
    if (gap) out.push({ item: "sheet", text: gap });
  }
  return out;
}

/** A task that counts: switched on, not finished, not put away. One of the site's own recipes is out (its steps and sheet are the site's, fixed). */
export const isActiveJob = (j: { enabled: boolean; finishedAt?: unknown; archivedAt?: unknown; recipe?: string | null }): boolean => j.enabled && !j.finishedAt && !j.archivedAt && !j.recipe;

/** «ناقص: الوصف، القواعد، توبيك النتيجة» — null when nothing is missing. */
export const missingWords = (m: readonly SheetMissing[]): string | null => (m.length ? `ناقص: ${m.map((x) => x.text).join("، ")}` : null);

/**
 * May this save go through? An active task whose sheet is incomplete is refused when the save would make it WORSE (a thing that was written is taken away) or would switch it ON (or make it new). An old task that was already incomplete can still be
 * edited — that is how it gets completed, one field at a time — and says what it still lacks (`still`). `before` is null for a task that does not exist yet.
 */
export function sheetVerdict(before: SheetFacts | null, wasActive: boolean, after: SheetFacts, willBeActive: boolean): { ok: boolean; missing: SheetMissing[]; worse: SheetMissing[] } {
  const missing = willBeActive ? sheetMissing(after) : [];
  if (!missing.length) return { ok: true, missing, worse: [] };
  const was = before && wasActive ? new Set(sheetMissing(before).map((m) => m.item)) : null;
  // a new task, or one being switched on: everything missing is a reason; an old active one: only what it did not lack before
  const worse = was ? missing.filter((m) => !was.has(m.item)) : missing;
  return { ok: worse.length === 0, missing, worse };
}

/**
 * The guard is ON everywhere. `SHEET_GUARD=off` exists only for the test suite written before D221 (its fixtures push bare jobs on purpose); `tests/setup-sheet-guard.ts` sets it and `tests/d221-sheet-guard.test.ts` turns it back on. Nothing in a deployment sets it.
 */
export const sheetGuardOn = (env: Record<string, string | undefined> = process.env): boolean => env.SHEET_GUARD !== "off";

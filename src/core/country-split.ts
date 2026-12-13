/**
 * «اقسمها لمهمتين» (T11 · D187): an OLD task that says two countries is never split by itself. When the owner presses the button and confirms, it becomes two tasks, one per country, each with all of the original (steps, rules, the sheet) and
 * its country's name after its own; the original is put away (never deleted). These are the pure parts: the plan of the two names, what a copy keeps of the places, and the row of a person's task. The writing is `src/server/country-split.ts`.
 */
import { GENERAL, normalizeChoice } from "./country-scope";

export interface SplitPart {
  country: string;
  name: string;
}

export type SplitPlan = { ok: true; parts: [SplitPart, SplitPart] } | { ok: false; error: string };

/** The longest name of a job (the same as `WorkflowPatch.name`). */
export const MAX_SPLIT_NAME = 120;

/** What the button says it cannot do: only a task that says exactly two countries is split (never «عام» with a country, never three). */
export const SPLIT_ONLY_TWO = "بتنقسم بس المهمة اللي مكتوب إلها بلدين بالضبط (بلدين مش «عام»)";

/**
 * The two parts of a task that says `countries`: one per country, in the order written, each named `الاسم — البلد`. A name too long is cut from the original's side so the country's name is never cut.
 */
export function planSplit(input: { name: string; countries: readonly string[]; nameOf: (key: string) => string; max?: number }): SplitPlan {
  const list = [...new Set(input.countries.map((c) => normalizeChoice(c) ?? c.trim()).filter(Boolean))];
  if (list.length !== 2 || list.includes(GENERAL) || list.some((c) => !normalizeChoice(c))) return { ok: false, error: SPLIT_ONLY_TWO };
  const max = input.max ?? MAX_SPLIT_NAME;
  const part = (country: string): SplitPart => {
    const tail = ` — ${input.nameOf(country)}`;
    const base = input.name.trim().slice(0, Math.max(1, max - tail.length)).trim();
    return { country, name: `${base}${tail}` };
  };
  return { ok: true, parts: [part(list[0]!), part(list[1]!)] };
}

/** Where the places are known from: the country of a store, and the store of a page (null = nobody knows). */
export interface PlaceLookup {
  storeCountry: (storeKey: string) => string | null;
  pageStore: (metaId: string) => string | null;
}

/**
 * The store and pages one copy keeps. A store goes to the copy of ITS country (a store of the other country is dropped from this copy; a store nobody knows stays on both, nothing is lost by a guess); a page follows its store's country,
 * and a page with no store stays on both.
 */
export function placesFor(country: string, own: { storeKey: string | null; pageKeys: readonly string[] }, book: PlaceLookup): { storeKey: string | null; pageKeys: string[] } {
  const storeCountry = own.storeKey ? book.storeCountry(own.storeKey) : null;
  const storeKey = own.storeKey && (storeCountry === null || storeCountry === country) ? own.storeKey : null;
  const pageKeys = own.pageKeys.filter((id) => {
    const store = book.pageStore(id);
    if (!store) return true;
    const c = book.storeCountry(store);
    return c === null || c === country;
  });
  return { storeKey, pageKeys };
}

/** A person's task as stored (the columns a copy has to carry). */
export interface TaskCopyRow {
  title: string;
  note: string | null;
  status: string;
  assignee: string | null;
  executor: string | null;
  dueAt: Date | null;
  priority: string;
  linkType: string | null;
  linkId: string | null;
  board: string;
  source: string;
}

/** The row of the copy of a person's task for one country: everything of the original, its name with the country's, and that one country. Nothing of the other system (`ws*`) is carried: the copy is a new task. */
export function taskCopy(src: TaskCopyRow, part: SplitPart): TaskCopyRow & { countries: string[] } {
  return {
    title: part.name,
    note: src.note,
    status: src.status,
    assignee: src.assignee,
    executor: src.executor,
    dueAt: src.dueAt,
    priority: src.priority,
    linkType: src.linkType,
    linkId: src.linkId,
    board: src.board,
    source: src.source,
    countries: [part.country],
  };
}

/** The scalar columns of a job that a copy takes straight from the original (the columns copied straight from the original (the three result fields are written by the edit road too: the split is the owner's own action)). */
export const JOB_COPY_COLUMNS = ["domain", "endsAt", "touches", "talksTo", "note", "runsFrom", "origin", "wake", "graceMin", "maxRunMin", "silenceMin", "notifyOn", "resultTypes", "resultSources", "requestedBy"] as const;

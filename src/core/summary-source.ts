/**
 * ONE SOURCE FOR A PUBLISHED SUMMARY (v7 · step 4-C, D249) — pure.
 *
 * A task that publishes a summary people read every day names it (a short name from a list the site keeps — the bank count, say) and says where its numbers come from (a source from another list). Two ENABLED
 * tasks that publish the same named summary from DIFFERENT sources raise ONE flag, «تضارب: نفس الملخص من مصدرين», on both tasks and on the home page. The site does not pick: the owner names the one source on the flag
 * (`summaries.approved`: summary → source). The other tasks then read «مصدرها مش المعتمد» until the owner points them at the named source or clears the naming.
 *
 * The site also lists the enabled tasks that post to the same topic as a task that declared a summary and declare none themselves: a publisher that says nothing about itself is still seen.
 */

/** The lists the site keeps (setting `summaries.book`): the summary names and the sources a task may pick from. */
export interface SummaryBook {
  names: string[];
  sources: string[];
}

/** Starting lists: the video bank's count and the two places its numbers can come from. The owner edits them in the settings. */
export const DEFAULT_SUMMARY_BOOK: SummaryBook = { names: ["عدّ بنك الفيديوهات"], sources: ["بنك الموقع", "الشيت"] };

const clean = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 60)).filter(Boolean))].slice(0, 40) : []);

/** The saved lists; a bad value gives the starting lists. An EMPTY list the owner saved stays empty (nothing may be picked then). */
export function summaryBookOf(raw: unknown): SummaryBook {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return DEFAULT_SUMMARY_BOOK;
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o.names) && !Array.isArray(o.sources)) return DEFAULT_SUMMARY_BOOK;
  return { names: clean(o.names), sources: clean(o.sources) };
}

/** The saved choice (setting `summaries.approved`): summary name → the one source. A bad row is dropped. */
export function approvedOf(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (k !== "__proto__" && typeof v === "string" && v.trim()) out[k] = v.trim().slice(0, 60);
  return out;
}

export interface SummaryTask {
  key: string;
  name: string;
  /** enabled and not finished/archived: only these count */
  active: boolean;
  summaryName: string | null;
  summarySource: string | null;
  resultTopic: string | null;
}

export type SummaryFlag = "conflict" | "not_approved";
export const FLAG_WORD: Record<SummaryFlag, string> = { conflict: "تضارب: نفس الملخص من مصدرين", not_approved: "مصدرها مش المعتمد" };

export interface SummaryConflict {
  summary: string;
  /** the tasks of this summary and the source each says */
  tasks: { key: string; name: string; source: string }[];
  /** the distinct sources, in the order they were met */
  sources: string[];
}

export interface SummaryState {
  /** summaries published from several sources with none named: ONE flag each, shown on every task of it and on the home page */
  conflicts: SummaryConflict[];
  /** task key → its flag */
  flags: Record<string, SummaryFlag>;
  /** the named source of each summary that has one and is still used by some task */
  approved: Record<string, string>;
  /** enabled tasks that post to the topic of a declared summary and declare none (and the topic they post to) */
  undeclared: { key: string; name: string; topic: string }[];
}

export function summaryState(tasks: readonly SummaryTask[], approvedIn: Record<string, string>): SummaryState {
  const live = tasks.filter((t) => t.active);
  const by = new Map<string, SummaryTask[]>();
  for (const t of live) if (t.summaryName && t.summarySource) by.set(t.summaryName, [...(by.get(t.summaryName) ?? []), t]);
  const conflicts: SummaryConflict[] = [];
  const flags: Record<string, SummaryFlag> = {};
  const approved: Record<string, string> = {};
  for (const [summary, list] of [...by.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const sources = [...new Set(list.map((t) => t.summarySource!))];
    const named = Object.hasOwn(approvedIn, summary) ? approvedIn[summary]! : null;
    if (named) {
      approved[summary] = named;
      // from the named source: fine; from another: its numbers are not the ones the owner stands behind
      for (const t of list) if (t.summarySource !== named) flags[t.key] = "not_approved";
    } else if (sources.length > 1) {
      conflicts.push({ summary, tasks: list.map((t) => ({ key: t.key, name: t.name, source: t.summarySource! })).sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key)), sources });
      for (const t of list) flags[t.key] = "conflict";
    }
  }
  // a topic that carries a declared summary: the enabled tasks posting to it that said nothing about their own
  const declaredTopics = new Set(live.filter((t) => t.summaryName && t.resultTopic).map((t) => t.resultTopic!));
  const undeclared = live
    .filter((t) => !t.summaryName && t.resultTopic && declaredTopics.has(t.resultTopic))
    .map((t) => ({ key: t.key, name: t.name, topic: t.resultTopic! }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  return { conflicts, flags, approved, undeclared };
}

/** May the owner save this pair? Both come from the lists the site keeps; a task names both or neither. */
export function summaryPickRefusal(name: string | null, source: string | null, book: SummaryBook): string | null {
  if ((name === null) !== (source === null)) return "الملخص ومصدره بيتكتبوا مع بعض: اختار الاتنين أو شيل الاتنين";
  if (name !== null && !book.names.includes(name)) return `«${name.slice(0, 40)}» مش من أسماء الملخصات اللي بيعرفها الموقع`;
  if (source !== null && !book.sources.includes(source)) return `«${source.slice(0, 40)}» مش من المصادر اللي بيعرفها الموقع`;
  return null;
}

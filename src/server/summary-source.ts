/**
 * ONE SOURCE FOR A PUBLISHED SUMMARY (v7 · step 4-C, D249) — the reads. One query for the enabled tasks and two settings; the rule is the pure one (src/core/summary-source.ts).
 */
import { approvedOf, summaryBookOf, summaryState, type SummaryBook, type SummaryState, type SummaryTask } from "@/core/summary-source";
import { db } from "./db";
import { getSetting } from "./settings";

export interface SummaryView extends SummaryState {
  book: SummaryBook;
}

export const summaryTasks = (rows: readonly { key: string; name: string; enabled: boolean; finishedAt?: Date | string | null; archivedAt?: Date | string | null; mergedInto?: string | null; summaryName: string | null; summarySource: string | null; resultTopic: string | null }[]): SummaryTask[] =>
  rows.map((r) => ({ key: r.key, name: r.name, active: r.enabled && !r.finishedAt && !r.archivedAt && !r.mergedInto, summaryName: r.summaryName ?? null, summarySource: r.summarySource ?? null, resultTopic: r.resultTopic ?? null }));

/** What the screens show: the flags, the conflicts, who declares nothing. Nothing about a demo: the caller does not ask. */
export async function loadSummaryView(): Promise<SummaryView> {
  const [rows, book, approved] = await Promise.all([
    db.workflow.findMany({ where: { enabled: true, archivedAt: null, finishedAt: null, mergedInto: null }, select: { key: true, name: true, enabled: true, summaryName: true, summarySource: true, resultTopic: true }, orderBy: { key: "asc" }, take: 1000 }),
    getSetting("summaries.book").then(summaryBookOf),
    getSetting("summaries.approved").then(approvedOf),
  ]);
  return { ...summaryState(summaryTasks(rows), approved), book };
}

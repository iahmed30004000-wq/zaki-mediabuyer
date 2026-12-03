/**
 * THE TASK SHEET, the server half (T10 · D169): the «الفعلي» from the run log (the last seven runs that went well), the names of the team for the words on the sheet, and the topics the owner can pick. Reads only.
 */
import { actualMinutes, ACTUAL_RUNS, type SheetActual } from "@/core/job-sheet-actual";
import { db } from "./db";
import { directoryNames, loadDirectory } from "./directory";

export async function loadActual(workflowKey: string): Promise<SheetActual> {
  // a few more than seven are read: a run that ended well but has no end time is not one of the seven
  const runs = await db.workflowRun.findMany({ where: { workflow: { key: workflowKey }, status: "ok" }, orderBy: { startedAt: "desc" }, take: ACTUAL_RUNS * 2, select: { status: true, startedAt: true, finishedAt: true, nodeStates: true } });
  return actualMinutes(runs);
}

export interface SheetPeople {
  names: Record<string, string>;
  /** who can be picked on the sheet's editor (active ones) */
  people: { key: string; name: string; kind: "person" | "agent" }[];
}

export async function loadSheetPeople(): Promise<SheetPeople> {
  const dir = await loadDirectory();
  return { names: await directoryNames(), people: dir.map((e) => ({ key: e.key, name: e.name, kind: e.kind })) };
}

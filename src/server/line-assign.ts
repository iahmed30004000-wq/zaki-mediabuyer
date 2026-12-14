/**
 * v7 · 9-C part 2 · «بدها خط»: the owner puts a line (or several, or «عام») on the tasks that have none, one by one or the ones he ticked. It goes through the one road that writes a line (`updateWorkflow`: checked against the
 * lines that exist, audited with the line before and after), so nothing here is a second door. A task that already has a line is never overwritten from this list (its own page changes it). Owner only: the caller checks.
 */
import { needsLine } from "@/core/business-lines";
import { db } from "./db";
import type { Actor } from "./audit";
import { RunRefused, WorkflowPatch, updateWorkflow } from "./workflows";

export const MAX_ASSIGN = 60;

export interface LineAssignResult {
  done: number;
  failed: { key: string; error: string }[];
}

export async function assignLines(keys: readonly string[], lines: readonly string[], actor: Actor): Promise<LineAssignResult> {
  const list = [...new Set(keys)];
  if (!list.length) throw new RunRefused("اختار مهمة");
  if (list.length > MAX_ASSIGN) throw new RunRefused(`أكتر من ${MAX_ASSIGN} مهمة مرة وحدة`);
  if (!lines.length) throw new RunRefused("اختار خط أو «عام»");
  // one read of what they carry now: a task that has a line is left as it is
  const rows = await db.workflow.findMany({ where: { key: { in: list } }, select: { key: true, lines: true } });
  const have = new Map(rows.map((r) => [r.key, r.lines ?? []] as const));
  const out: LineAssignResult = { done: 0, failed: [] };
  for (const key of list) {
    try {
      if (!have.has(key)) throw new RunRefused("المهمة مش موجودة");
      if (!needsLine(have.get(key))) throw new RunRefused("عندها خط، غيّرو من صفحتها");
      const card = await updateWorkflow(key, WorkflowPatch.parse({ lines: [...lines] }), actor);
      if (!card) throw new RunRefused("المهمة مش موجودة");
      out.done++;
    } catch (e) {
      out.failed.push({ key, error: e instanceof Error ? e.message : "صار خطأ" });
    }
  }
  return out;
}

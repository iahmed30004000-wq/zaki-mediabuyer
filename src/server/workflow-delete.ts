/**
 * DELETING A TASK FOR GOOD (LEGO · D85). Archiving stays as it is (it hides a task and keeps everything); this is the other thing the owner asked for: the task, its drawings (every version), its
 * runs and the requests to carry it out are gone. Only the owner (the route asks `owner_only`), never while a run of it is going, and every one leaves a row in the audit log — whose
 * entry keeps the name and the number, so «what was deleted?» always has an answer. The decisions the owner made on its approvals are not part of the task and stay.
 */
import { db } from "./db";
import { audit, type Actor } from "./audit";

export class DeleteRefused extends Error {}

/** A run in one of these is going or about to: its task is not deleted under it. */
const GOING = ["queued", "running", "waiting"];

export const RUNNING_REFUSAL = "المهمة شغّالة هلق — استنى تخلص أو أوقفها، وبعدين احذفها";

async function remove(row: { id: string; key: string; name: string; number: number | null; archivedAt: Date | null }, actor: Actor): Promise<void> {
  const going = await db.workflowRun.count({ where: { workflowId: row.id, status: { in: GOING } } });
  if (going) throw new DeleteRefused(RUNNING_REFUSAL);
  const openAsks = await db.handoff.count({ where: { workflowKey: row.key, status: "claimed" } });
  if (openAsks) throw new DeleteRefused(RUNNING_REFUSAL);
  await db.$transaction(async (tx) => {
    await tx.workflowRun.deleteMany({ where: { workflowId: row.id } });
    await tx.workflowVersion.deleteMany({ where: { workflowId: row.id } });
    await tx.handoff.deleteMany({ where: { workflowKey: row.key } });
    await tx.workflow.deleteMany({ where: { id: row.id } });
  });
  await audit(actor, "workflow.delete", { type: "workflow", id: row.id }, { before: { key: row.key, name: row.name, number: row.number, archived: !!row.archivedAt } });
}

/** One task, for good. Null: there is no such task. */
export async function deleteWorkflowPermanently(key: string, actor: Actor): Promise<{ key: string; name: string } | null> {
  const row = await db.workflow.findUnique({ where: { key } });
  if (!row) return null;
  await remove(row, actor);
  return { key: row.key, name: row.name };
}

/** Every archived task, for good. A task that is going right now is left (and counted), the rest go. A task that was MERGED into another is not archived work: it stays, with its number, so its old key still leads to the one that kept it (T6 · D156). */
export async function purgeArchived(actor: Actor): Promise<{ deleted: number; skipped: number }> {
  const rows = await db.workflow.findMany({ where: { archivedAt: { not: null }, mergedInto: null } });
  let deleted = 0;
  let skipped = 0;
  for (const row of rows) {
    try {
      await remove(row, actor);
      deleted++;
    } catch (e) {
      if (e instanceof DeleteRefused) skipped++;
      else throw e;
    }
  }
  return { deleted, skipped };
}

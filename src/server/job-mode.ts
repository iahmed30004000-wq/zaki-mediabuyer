/**
 * THE MODE OF A JOB, written (T4 · D145). To «منفّذ» only after a passed try-run of the same version of the steps (`canSwitchTo`); back to «عارض» any time. The change is in the audit log with who made it.
 */
import { canSwitchTo, modeOf, type JobMode } from "@/core/job-mode";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { loadJob } from "./job-map";
import { UnknownJob } from "./workflows";

export class ModeRefused extends Error {
  constructor(message: string, public status = 409) {
    super(message);
  }
}

export async function setJobMode(key: string, to: JobMode, actor: Actor): Promise<{ key: string; mode: JobMode }> {
  const wf = await loadJob(key);
  if (!wf || wf.archivedAt) throw new UnknownJob([]);
  const check = canSwitchTo(to, { tryOk: wf.tryOk ?? null, tryVersion: wf.tryVersion ?? null, version: wf.version });
  if (!check.ok) throw new ModeRefused(check.why);
  const before = modeOf(wf.mode);
  if (before !== to) {
    await db.workflow.update({ where: { id: wf.id }, data: { mode: to } });
    await audit(actor, "workflow.mode", { type: "workflow", id: wf.key }, { before: { mode: before }, after: { mode: to } });
  }
  return { key: wf.key, mode: to };
}

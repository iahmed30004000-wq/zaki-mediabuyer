/** Writing the drafted steps (audit A16, D129). The preview touches nothing; applying needs the number the preview said, and writes each task through the one task writer (a new version, kept history, the privacy check). */
import { planSteps, stepsGraph, type StepsMapT } from "@/core/steps-import";
import { GraphSchema, type Executor, type WfGraph } from "@/core/workflow";
import { audit, type Actor } from "./audit";
import { HttpError } from "./auth";
import { db } from "./db";
import { updateWorkflow } from "./workflows";

const EMPTY: WfGraph = { nodes: [], edges: [] };

async function siteJobs(keys: string[]) {
  const rows = await db.workflow.findMany({ where: { key: { in: keys }, archivedAt: null }, select: { key: true, name: true, graph: true, executor: true, version: true } });
  return rows.map((r) => ({ ...r, graph: GraphSchema.safeParse(r.graph).data ?? EMPTY }));
}

export async function previewSteps(map: StepsMapT) {
  return planSteps(await siteJobs(Object.keys(map.steps)), map);
}

export async function applySteps(map: StepsMapT, expectAdd: number, actor: Actor) {
  const jobs = await siteJobs(Object.keys(map.steps));
  const plan = planSteps(jobs, map);
  if (plan.add.length !== expectAdd) throw new HttpError(409, `المعاينة قديمة: هلق رح تنكتب خطوات ${plan.add.length} مهمة مش ${expectAdd} — عاين من جديد`);
  const done: string[] = [];
  const failed: { key: string; why: string }[] = [];
  for (const a of plan.add) {
    const j = jobs.find((x) => x.key === a.key)!;
    try {
      await updateWorkflow(a.key, { graph: stepsGraph(j, j.executor as Executor, map.steps[a.key]!), baseVersion: j.version, note: "خطوات من المسودة (للمراجعة)" }, actor);
      done.push(a.key);
    } catch (e) {
      failed.push({ key: a.key, why: e instanceof Error ? e.message.slice(0, 200) : "ما انحفظت" });
    }
  }
  await audit(actor, "workflow.steps_import", { type: "workflow", id: "steps" }, { after: { written: done, failed: failed.map((f) => f.key) } });
  return { written: done.length, kept: plan.kept.length, failed };
}

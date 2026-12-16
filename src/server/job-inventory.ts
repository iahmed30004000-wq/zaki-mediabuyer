/**
 * THE INVENTORY OF THE JOBS, read (T4 · D146): for every job that is not put away or merged, who carries out each step and whether the site does it itself — from the very plan a real run uses. Read-only; it touches no job.
 */
import { isDraftGraph } from "@/core/alert-digest";
import { executesOf, inventoryOf, jobLine, type InvJob } from "@/core/job-inventory";
import { modeOf } from "@/core/job-mode";
import { planWorkflow, siteConfigFrom } from "@/core/step-exec";
import { GraphSchema } from "@/core/workflow";
import { db } from "./db";
import { adapterMissing, adapterSupports } from "./piece-adapters";
import { loadDoerContext } from "./step-exec";

export async function loadInventory(): Promise<InvJob[]> {
  const [rows, ctx] = await Promise.all([db.workflow.findMany({ where: { archivedAt: null, mergedInto: null }, orderBy: [{ number: "asc" }, { name: "asc" }] }), loadDoerContext()]);
  const cfg = siteConfigFrom(process.env);
  return rows.map((w): InvJob => {
    const g = GraphSchema.safeParse(w.graph);
    const graph = g.success ? g.data : { nodes: [], edges: [] };
    const mode = modeOf(w.mode);
    const plan = planWorkflow(graph, cfg, { adapters: adapterSupports, missing: adapterMissing, doers: ctx.doers, jobAssignee: w.assigneeKey, names: ctx.names, ...(mode === "confirm" ? { confirm: { approved: new Set<string>() } } : {}) });
    const steps = inventoryOf(plan, ctx.names);
    const draft = isDraftGraph(graph);
    const executes = executesOf(steps);
    return { key: w.key, number: w.number, name: w.name, enabled: w.enabled && !w.finishedAt, mode, assignee: ctx.names(w.assigneeKey ?? "claude"), draft, executes, steps, line: jobLine(executes, steps, mode, draft) };
  });
}

/**
 * APPLYING THE APPROVED TASK MAP (audit A10, D123). The preview touches nothing. Applying needs the number of tasks it will delete, as the preview said it:
 * a different number means the site moved since he looked, and nothing happens. A running task stops the whole apply before anything is deleted. Each deleted
 * task leaves its audit row (src/server/workflow-delete.ts); Workspace cards are made through the Workspace door with one stable key each, so a retry never
 * makes a second card. Nothing here touches Meta, the OMS or money.
 */
import type { Prisma } from "@prisma/client";
import { planMap, type MapTaskT, type SiteJob, type TaskMapT } from "@/core/job-map-sync";
import { doorError, pickBoard } from "@/core/workspace-door";
import { ensureLayout } from "@/core/workflow-edit";
import type { WfGraph } from "@/core/workflow";
import { audit, type Actor } from "./audit";
import { HttpError } from "./auth";
import { db } from "./db";
import { nextJobNumber, withNumberLock } from "./job-map";
import { deleteWorkflowPermanently } from "./workflow-delete";
import { doorCall, realDoorDeps, type DoorDeps } from "./workspace";

const GOING = ["queued", "running", "waiting"];
const json = (v: unknown) => v as Prisma.InputJsonValue;

async function siteJobs(): Promise<(SiteJob & { id: string; scheduleText: string | null })[]> {
  return db.workflow.findMany({ where: { archivedAt: null }, orderBy: { number: "asc" }, select: { id: true, key: true, name: true, number: true, schedule: true, scheduleText: true, assigneeKey: true, wsCardId: true } });
}

/** What would happen, and a copy of everything that would be deleted (to keep before pressing). */
export async function previewMap(map: TaskMapT) {
  const site = await siteJobs();
  const plan = planMap(site, map);
  const copy = await db.workflow.findMany({ where: { key: { in: plan.remove.map((r) => r.key) } } });
  return { ...plan, copy };
}

async function create(t: MapTaskT, actor: Actor, now: Date) {
  const graph: WfGraph = ensureLayout({ nodes: [{ id: "start", type: "trigger", label: t.scheduleText, executor: "system", permission: "green" }], edges: [] });
  await withNumberLock(async (tx) => {
    const made = await tx.workflow.create({
      data: {
        key: t.key,
        name: t.name,
        description: t.description ?? null,
        domain: t.domain,
        kind: "recurring",
        schedule: t.schedule,
        scheduleText: t.scheduleText,
        executor: t.owner === "muse" ? "muse" : "claude_mcp",
        assigneeKey: t.owner,
        wake: "self",
        enabled: true,
        source: "ui",
        dataSource: "mcp",
        permission: "green",
        graph: json(graph),
        number: await nextJobNumber(tx),
        wsCardId: t.card ?? null,
        // the slots of before this moment are not counted against it
        scheduleChangedAt: now,
        ...(t.quiet ? { notifyOn: ["failed", "stuck"] } : {}),
      },
    });
    await tx.workflowVersion.create({ data: { workflowId: made.id, version: 1, graph: json(graph), note: "من خريطة المهام المعتمدة", createdBy: actor.id ?? actor.type } });
  });
}

/** One card per task that has none: «mb-job-<key>» makes every retry the same card. */
async function makeCards(tasks: readonly MapTaskT[], door: DoorDeps | null): Promise<{ made: number; failed: { key: string; why: string }[] }> {
  const out = { made: 0, failed: [] as { key: string; why: string }[] };
  if (!tasks.length) return out;
  const refuse = (why: string) => ({ made: out.made, failed: tasks.map((t) => ({ key: t.key, why })) });
  if (!door) return refuse("Workspace مش مربوط");
  const boards = await doorCall(door, "GET", "/api/v1/boards");
  if (!boards.ok) return refuse(doorError(boards.status, boards.code).why);
  const board = pickBoard((boards.list ?? []) as { id: string }[], door.cfg.boardId);
  if (!board.ok) return refuse(board.why);
  for (const t of tasks) {
    const r = await doorCall(door, "POST", "/api/v1/tasks", { title: t.name, boardId: board.id, priority: "NORMAL", externalRef: `mb:job/${t.key}` }, `mb-job-${t.key}`);
    if (r.ok && typeof r.data?.id === "string") {
      await db.workflow.update({ where: { key: t.key }, data: { wsCardId: r.data.id } });
      out.made++;
      continue;
    }
    const e = r.ok ? { why: "ردّ غير مفهوم", stop: false } : doorError(r.status, r.code);
    out.failed.push({ key: t.key, why: e.why });
    if (e.stop) break;
  }
  return out;
}

export async function applyMap(map: TaskMapT, expectRemove: number, actor: Actor, now = new Date(), door: DoorDeps | null = realDoorDeps()) {
  const site = await siteJobs();
  const plan = planMap(site, map);
  if (plan.errors.length) throw new HttpError(400, plan.errors[0]!);
  if (plan.remove.length !== expectRemove) throw new HttpError(409, `المعاينة قديمة: هلق رح تنمسح ${plan.remove.length} مهمة مش ${expectRemove} — عاين من جديد`);
  const going = await db.workflowRun.count({ where: { workflowId: { in: site.filter((s) => plan.remove.some((r) => r.key === s.key)).map((s) => s.id) }, status: { in: GOING } } });
  if (going) throw new HttpError(409, "في مهمة من اللي رح تنمسح شغّالة هلق — استنى تخلص وبعدين نفّذ");

  for (const r of plan.remove) await deleteWorkflowPermanently(r.key, actor);
  for (const t of plan.create) await create(t, actor, now);
  // a kept task: nothing but its card
  for (const t of map.tasks.filter((x) => x.card)) await db.workflow.updateMany({ where: { key: t.key, wsCardId: null }, data: { wsCardId: t.card! } });
  const cards = await makeCards(map.tasks.filter((t) => plan.newCards.includes(t.key)), door);
  await audit(actor, "workflow.map_sync", { type: "workflow", id: "map" }, { after: { deleted: plan.remove.map((r) => r.key), created: plan.create.map((c) => c.key), cards: cards.made } });

  const after = await siteJobs();
  const bySite = new Map(after.map((s) => [s.key, s]));
  return {
    deleted: plan.remove.length,
    created: plan.create.length,
    cardsMade: cards.made,
    cardsFailed: cards.failed,
    table: map.tasks.map((t) => {
      const s = bySite.get(t.key);
      return { name: s?.name ?? t.name, owner: t.owner, schedule: s?.scheduleText ?? t.scheduleText, key: t.key, card: s?.wsCardId ?? null, linked: !!s?.wsCardId };
    }),
  };
}

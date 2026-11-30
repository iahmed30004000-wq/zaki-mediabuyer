/**
 * THE OWNER'S TWO MATCHES (prompt W2, step 2 and 3): which Workspace person each person here is, and which column of one board each stage is. Matched by hand
 * once — never by name. The people numbers of «مهام الفريق» are read from Workspace and shown beside the people the owner matched.
 */
import { z } from "zod";
import { STAGES, type PersonStats } from "@/core/workspace-w2";
import { audit } from "./audit";
import { HttpError } from "./auth";
import { db } from "./db";
import { setSetting } from "./settings";
import { jobColumns } from "./workspace-jobs";
import { realDoorDeps, type DoorDeps } from "./workspace";
import { boardCards, boards, columnMap, peopleStats } from "./workspace-w2";

export async function loadSetup(boardId: string | null, d: DoorDeps | null = realDoorDeps()) {
  const [map, actors, stats] = await Promise.all([columnMap(), db.actor.findMany({ where: { kind: "person", active: true }, orderBy: { key: "asc" }, select: { key: true, name: true, wsUserId: true } }), peopleStats(d)]);
  const board = boardId ?? map.boardId;
  const [list, found] = d && stats.linked ? await Promise.all([boards(d), board ? boardCards(d, board) : Promise.resolve(null)]) : [[], null];
  const columns = new Map((found?.cards ?? []).flatMap((c) => (c.column ? [[c.column.id, c.column.name ?? c.column.id] as const] : [])));
  return { connected: !!d, linked: stats.linked, actors, people: stats.rows.map((p) => ({ id: p.id, name: p.name })), boards: list, boardId: board, columns: [...columns].map(([id, name]) => ({ id, name })), map, jobs: await jobColumns() };
}

const Id = z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/);
export const SetupSave = z
  .object({
    people: z.record(z.string().max(40), Id.nullable()).optional(),
    map: z.object({ boardId: Id, columns: z.partialRecord(z.enum(STAGES), Id) }).strict().optional(),
    jobs: z.object({ boardId: Id, done: Id, planned: Id }).strict().refine((j) => j.done !== j.planned, "العمودين لازم يختلفوا").optional(),
  })
  .strict();

export async function saveSetup(input: z.infer<typeof SetupSave>, userId: string, d: DoorDeps | null = realDoorDeps()): Promise<void> {
  if (input.people) {
    const stats = await peopleStats(d);
    if (!stats.linked) throw new HttpError(409, "ما قدرنا نقرا الأشخاص من الورك سبيس — اعمل المفتاح الجديد أول");
    const known = new Set(stats.rows.map((p) => p.id));
    const chosen = Object.values(input.people).filter((v): v is string => !!v);
    if (new Set(chosen).size !== chosen.length) throw new HttpError(400, "نفس شخص الورك سبيس مختار لأكتر من واحد");
    if (chosen.some((id) => !known.has(id))) throw new HttpError(400, "في شخص مش بقائمة الورك سبيس");
    for (const [key, wsUserId] of Object.entries(input.people)) {
      // a Workspace person moves from whoever held it
      if (wsUserId) await db.actor.updateMany({ where: { wsUserId, key: { not: key } }, data: { wsUserId: null } });
      await db.actor.updateMany({ where: { key, kind: "person" }, data: { wsUserId } });
    }
    await audit({ type: "user", id: userId }, "workspace.people", { type: "setting", id: "workspace.people" }, { after: { matched: chosen.length } });
  }
  if (input.map) {
    const ids = Object.values(input.map.columns);
    if (new Set(ids).size !== ids.length) throw new HttpError(400, "نفس العمود مختار لأكتر من مرحلة");
    await setSetting("workspace.map", input.map, userId);
  }
  // runs that ended before this moment move nothing
  if (input.jobs) await setSetting("workspace.jobs", { ...input.jobs, since: new Date().toISOString() }, userId);
}

export interface TeamNumbers {
  key: string;
  name: string;
  stats: PersonStats;
}

/** The Workspace numbers of the matched people the caller may see (`keys` null = everybody). Empty when the door is not linked. */
export async function teamNumbers(keys: string[] | null, d: DoorDeps | null = realDoorDeps()): Promise<TeamNumbers[]> {
  if (!d) return [];
  const actors = await db.actor.findMany({ where: { kind: "person", active: true, wsUserId: { not: null }, ...(keys ? { key: { in: keys } } : {}) }, orderBy: { key: "asc" }, select: { key: true, name: true, wsUserId: true } });
  if (!actors.length) return [];
  const stats = await peopleStats(d);
  return actors.flatMap((a) => {
    const s = stats.rows.find((p) => p.id === a.wsUserId);
    return s ? [{ key: a.key, name: a.name, stats: s }] : [];
  });
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { can } from "@/core/roles";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { db } from "@/server/db";
import { taskKeysFor } from "@/server/directory";
import { assertTasksInScope } from "@/server/task-scope";
import { realDoorDeps } from "@/server/workspace";
import { boardCards, cardLog, columnMap, LinkRefused, linkCard } from "@/server/workspace-w2";

export const dynamic = "force-dynamic";

/**
 * GET /api/tasks/:id/workspace — the card behind a person's task: its «السجل», read from Workspace now and kept nowhere. A task with no card lists the cards
 * of the mapped board for whoever may manage tasks, to link one.
 */
export async function GET(_req: Request, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP;
  try {
    const caller = await requireCapability("tasks.own");
    if (caller.demo) return NextResponse.json({ card: false, lines: [], cards: [] });
    const t = await db.task.findUnique({ where: { id: params.id }, select: { assignee: true, wsId: true } });
    const keys = await taskKeysFor(caller);
    if (!t || (keys && (!t.assignee || !keys.includes(t.assignee)))) throw new HttpError(403, "هاي مهمة مش مهمتك");
    if (t.wsId) return NextResponse.json({ card: true, ...(await cardLog(t.wsId)), cards: [] });
    const d = realDoorDeps();
    const map = d && can(caller.role, "tasks.manage") ? await columnMap() : null;
    const found = d && map?.boardId ? await boardCards(d, map.boardId) : null;
    const taken = new Set(found?.cards.length ? (await db.task.findMany({ where: { wsId: { in: found.cards.map((c) => c.id) } }, select: { wsId: true } })).map((x) => x.wsId) : []);
    return NextResponse.json({ card: false, lines: [], cards: (found?.cards ?? []).filter((c) => !taken.has(c.id)).map((c) => ({ id: c.id, title: c.number === null ? c.title : `#${c.number} ${c.title}` })) });
  } catch (e) {
    return errorResponse(e);
  }
}

const Link = z.object({ cardId: z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/) }).strict();

/** POST /api/tasks/:id/workspace — «اربط بكرت موجود»: one card, one task. */
export async function POST(req: Request, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP;
  try {
    const caller = await requireCapability("tasks.manage");
    if (caller.demo) return NextResponse.json({ ok: true, demo: true });
    await assertTasksInScope(caller, [params.id]);
    const b = Link.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "طلب غير مفهوم");
    try {
      await linkCard(params.id, b.data.cardId, { type: "user", id: caller.id });
    } catch (e) {
      if (e instanceof LinkRefused) throw new HttpError(409, e.message);
      throw e;
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

import { NextResponse } from "next/server";
import { checkActor } from "@/core/directory";
import { ACTOR_PRESETS, REACH_WAYS } from "@/core/pieces";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { loadDirectory } from "@/server/directory";

export const dynamic = "force-dynamic";

/** GET /api/team/actors — the team directory (people and agents). The owner's. A Telegram number is never in the answer: only whether one is set. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json({ actors: await loadDirectory({ includeInactive: true }) });
  } catch (e) {
    return errorResponse(e);
  }
}

/**
 * POST /api/team/actors { key, name, kind, team?, preset?, thinks?, way? } — adds a person or an agent (a desk of the office). Their name is written here, never in the code. `preset` is one of the desks the office
 * offers (it also says whether he thinks); `way` is how an agent gets its work (tools · push · browser) and only an agent has one. The key of an agent's door is made on «الإعدادات ← الفريق», never here.
 */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (caller.demo) throw new HttpError(403, "بلا تسجيل دخول ما بينضاف حدا");
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const c = checkActor(body ?? {}, { creating: true });
    if (!c.ok) throw new HttpError(400, c.error);
    if (await db.actor.findUnique({ where: { key: c.value.key } })) throw new HttpError(409, "هالمفتاح مستعمل");
    const preset = body?.preset === undefined || body?.preset === null || body?.preset === "" ? null : ACTOR_PRESETS.find((p) => p.key === body.preset);
    if (preset === undefined) throw new HttpError(400, "قالب المكتب مش معروف");
    const way = body?.way === undefined || body?.way === null || body?.way === "" ? null : REACH_WAYS.find((w) => w.key === body.way)?.key;
    if (way === undefined) throw new HttpError(400, "طريقة وصول الشغل مش معروفة");
    if (way && c.value.kind !== "agent") throw new HttpError(400, "الشخص ما إله طريقة وصول شغل");
    const thinks = c.value.kind === "agent" ? (typeof body?.thinks === "boolean" ? body.thinks : (preset?.thinks ?? true)) : false;
    const row = await db.actor.create({ data: { ...c.value, ...(preset ? { preset: preset.key } : {}), thinks, ...(way ? { way } : {}) } });
    await audit({ type: "user", id: caller.id }, "team.actor_create", { type: "actor", id: row.key }, { after: { key: row.key, kind: row.kind, team: row.team, preset: row.preset, way: row.way } });
    return NextResponse.json({ ok: true, key: row.key }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { DEFAULT_HAS, NEEDS, doerHas, hasSettingOf } from "@/core/needs";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { db } from "@/server/db";
import { getSetting, setSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

/** GET /api/agents/has — the agents and what each one has (v7 · step 4-A, D247): the built-in answer, over it what the owner wrote. Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    const [agents, saved] = await Promise.all([db.actor.findMany({ where: { kind: "agent", active: true }, select: { key: true, name: true }, orderBy: { key: "asc" } }), getSetting("agents.has").then(hasSettingOf)]);
    return NextResponse.json({ agents: agents.map((a) => ({ ...a, has: doerHas(a.key, saved), builtIn: Object.hasOwn(DEFAULT_HAS, a.key) && !Object.hasOwn(saved, a.key) })) });
  } catch (e) {
    return errorResponse(e);
  }
}

const Save = z.object({ has: z.record(z.string().min(1).max(60), z.array(z.enum(NEEDS.filter((n) => n !== "nothing") as [string, ...string[]])).max(3)) }).strict();

/** PUT /api/agents/has `{ has: { <agent>: [need…] } }` — saves the agents named (an empty list says «has none»); the rest stay as they were. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Save.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "اختيار مش مضبوط");
    const known = new Set((await db.actor.findMany({ where: { kind: "agent" }, select: { key: true } })).map((a) => a.key));
    const unknown = Object.keys(b.data.has).filter((k) => !known.has(k));
    if (unknown.length) throw new HttpError(400, `وكيل مش معروف: ${unknown.join("، ")}`);
    const next = { ...hasSettingOf(await getSetting("agents.has")), ...hasSettingOf(b.data.has) };
    await setSetting("agents.has", next, caller.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

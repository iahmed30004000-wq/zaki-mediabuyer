import { NextResponse } from "next/server";
import { z } from "zod";
import { isHM } from "@/core/presence";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { db } from "@/server/db";
import { loadAsleepHours } from "@/server/presence";
import { setSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

/** GET /api/agents/asleep-hours — the agents and the hours the owner marked as each one's sleep (v7 · step 3-A, D245). Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    const [agents, hours] = await Promise.all([db.actor.findMany({ where: { kind: "agent", active: true }, select: { key: true, name: true }, orderBy: { key: "asc" } }), loadAsleepHours()]);
    return NextResponse.json({ agents, hours });
  } catch (e) {
    return errorResponse(e);
  }
}

const hm = z.string().refine(isHM, "الوقت بصيغة HH:MM");
const Save = z.object({ hours: z.record(z.string().min(1).max(60), z.object({ from: hm, to: hm }).strict().refine((h) => h.from !== h.to, "بداية النوم ونهايته مش نفس الوقت").nullable()) }).strict();

/** PUT /api/agents/asleep-hours `{ hours: { <agent>: { from, to } | null } }` — saves the agents named (null clears one); the rest stay as they were. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Save.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "الساعات مش مضبوطة: " + b.error.issues.slice(0, 2).map((i) => i.message).join(" · "));
    const known = new Set((await db.actor.findMany({ where: { kind: "agent" }, select: { key: true } })).map((a) => a.key));
    const unknown = Object.keys(b.data.hours).filter((k) => !known.has(k));
    if (unknown.length) throw new HttpError(400, `وكيل مش معروف: ${unknown.join("، ")}`);
    const next = { ...(await loadAsleepHours()) };
    for (const [k, h] of Object.entries(b.data.hours)) {
      if (h) next[k] = h;
      else delete next[k];
    }
    await setSetting("agents.asleep_hours", next, caller.id);
    return NextResponse.json({ ok: true, hours: next });
  } catch (e) {
    return errorResponse(e);
  }
}

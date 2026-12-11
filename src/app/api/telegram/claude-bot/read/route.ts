import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { setRead, groupOptions, topicOptions } from "@/server/claude-bot";

export const dynamic = "force-dynamic";

const Body = z.object({ chatId: z.string().trim().regex(/^-?\d{1,20}$/), threadId: z.number().int().min(0).max(2_147_483_647), on: z.boolean() }).strict();

/** PUT /api/telegram/claude-bot/read `{ chatId, threadId, on }` — the owner's switch for reading ONE topic (OFF until he turns it on). Owner only; audited. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "التوبيك مش مفهوم");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    await setRead(parsed.data.chatId, parsed.data.threadId, parsed.data.on, caller.id);
    const [topics, groups] = await Promise.all([topicOptions(), groupOptions()]);
    return NextResponse.json({ ok: true, topics, groups });
  } catch (e) {
    return errorResponse(e);
  }
}

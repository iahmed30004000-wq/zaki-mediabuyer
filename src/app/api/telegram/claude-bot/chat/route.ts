import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { setApproved, groupOptions, topicOptions } from "@/server/claude-bot";

export const dynamic = "force-dynamic";

const Body = z.object({ chatId: z.string().trim().regex(/^-?\d{1,20}$/), on: z.boolean() }).strict();

/** PUT /api/telegram/claude-bot/chat `{ chatId, on }` — the owner lets the bot work in ONE group (OFF until he does; Telegram lets anyone add a bot to a group). Owner only; audited. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "الجروب مش مفهوم");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    await setApproved(parsed.data.chatId, parsed.data.on, caller.id);
    const [topics, groups] = await Promise.all([topicOptions(), groupOptions()]);
    return NextResponse.json({ ok: true, topics, groups });
  } catch (e) {
    return errorResponse(e);
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { botView, clearBot, saveToken, topicOptions } from "@/server/claude-bot";

export const dynamic = "force-dynamic";

/**
 * «بوت Claude» (D237) — the one bot Claude reads and sends Telegram through. Owner only.
 * GET → its state (never the key: only its last four) and the topics it has seen · PUT `{ token }` → seals the key · DELETE → removes the bot and what was kept from the groups.
 */
export async function GET() {
  try {
    await requireCapability("owner_only");
    if (isDemo(process.env)) return NextResponse.json({ demo: true });
    return NextResponse.json({ bot: await botView(), topics: await topicOptions() });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({ token: z.string().trim().min(10).max(120) }).strict();

export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "اكتب مفتاح البوت");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    await saveToken(parsed.data.token, caller.id);
    return NextResponse.json({ ok: true, bot: await botView() });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE() {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    await clearBot(caller.id);
    return NextResponse.json({ ok: true, bot: await botView() });
  } catch (e) {
    return errorResponse(e);
  }
}

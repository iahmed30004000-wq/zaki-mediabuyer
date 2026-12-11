import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, requireCapability } from "@/server/auth";
import { botView, testBot } from "@/server/claude-bot";

export const dynamic = "force-dynamic";

/** POST /api/telegram/claude-bot/test — «جرّب»: asks Telegram who the bot is (`getMe`) and answers its name. Sends nothing to any group. Owner only. */
export async function POST() {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const r = await testBot();
    return NextResponse.json({ ...r, bot: await botView() }, { status: r.ok ? 200 : 422 });
  } catch (e) {
    return errorResponse(e);
  }
}

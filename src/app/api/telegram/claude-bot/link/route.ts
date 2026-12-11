import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, requireCapability } from "@/server/auth";
import { botView, linkBot } from "@/server/claude-bot";

export const dynamic = "force-dynamic";

/** POST /api/telegram/claude-bot/link — «اربط»: tells Telegram to send this bot's messages to the site (the secret is made here and sealed). Owner only. */
export async function POST() {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const r = await linkBot(caller.id);
    return NextResponse.json({ ...r, bot: await botView() }, { status: r.ok ? 200 : 422 });
  } catch (e) {
    return errorResponse(e);
  }
}

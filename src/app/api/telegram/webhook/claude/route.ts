import { NextResponse } from "next/server";
import { hookSecretOk, ingest } from "@/server/claude-bot";

export const dynamic = "force-dynamic";

/**
 * POST /api/telegram/webhook/claude — Telegram calls this for «بوت Claude» (D237), with the secret the site made when the owner pressed «اربط» (`X-Telegram-Bot-Api-Secret-Token`). The site's own
 * bot has its own door (../route.ts). Whatever happens inside, Telegram is answered 200 (a refusal would make it send the same update again and again).
 */
export async function POST(req: Request) {
  const given = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  // no header = not Telegram: no need to touch the database
  if (!given || !(await hookSecretOk(given).catch(() => false))) return NextResponse.json({ ok: false }, { status: 401 });
  try {
    await ingest(await req.json().catch(() => null));
  } catch (e) {
    // the class only: a database error can echo what it was given (names of senders)
    console.error("claude bot update failed:", e instanceof Error ? e.constructor.name : "error");
  }
  return NextResponse.json({ ok: true });
}

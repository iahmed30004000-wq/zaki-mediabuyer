import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { groupRows, topicRows } from "@/core/telegram-topics";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { loadBook, lastDeliveries, previewPaste, saveBook } from "@/server/topics";

export const dynamic = "force-dynamic";

/** GET /api/telegram/topics — the topics register as the screen shows it: each group and its number, each topic and its number, what is still missing, and the last message told to each. Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    const book = await loadBook();
    return NextResponse.json({ book, groups: groupRows(book), topics: topicRows(book), last: await lastDeliveries().catch(() => ({})) });
  } catch (e) {
    return errorResponse(e);
  }
}

const Save = z.object({ book: z.unknown() }).strict();

/** PUT /api/telegram/topics {book} — saves the register (checked: whole numbers, a group's number is negative, no number twice). It sends nothing: no message leaves from this screen. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Save.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "الجدول مش مفهوم");
    const saved = await saveBook(b.data.book, caller.id);
    return NextResponse.json({ ok: true, version: saved.version, topics: topicRows(saved.book) });
  } catch (e) {
    return errorResponse(e);
  }
}

const Paste = z.object({ text: z.string().max(8000) }).strict();

/** POST /api/telegram/topics {text} — reads pasted lines («الادارة (chat -…): ملخصات ميوز 12 · …») and answers what the register would be with them. Nothing is saved: the screen shows it first. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Paste.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "الصق نص أقصر");
    const { patch, book } = await previewPaste(b.data.text);
    return NextResponse.json({ ok: true, book, notes: patch.notes, added: { groups: patch.groups.length, topics: patch.topics.length, numbers: Object.keys(patch.threads).length + Object.keys(patch.chats).length } });
  } catch (e) {
    return errorResponse(e);
  }
}

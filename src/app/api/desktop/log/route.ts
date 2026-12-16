import { NextResponse } from "next/server";
import { z } from "zod";
import { maskPrivate } from "@/gateway/privacy";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/** the most the site takes in one hour from the program (a flood is dropped, never stored) and the most one log may weigh */
const MAX_PER_HOUR = 10;
const MAX_BODY = 40_000;
const KIND = "desktop.log";

const Body = z
  .object({
    // the head of the alert is built from these: only the program's own shapes are taken (never free text from whoever finds the door)
    app: z.literal("Zaki Tasks"),
    version: z.string().regex(/^\d{1,3}\.\d{1,3}\.\d{1,6}$/),
    os: z.string().regex(/^[A-Za-z0-9 ._-]{1,60}$/),
    electron: z.string().regex(/^\d{1,3}\.\d{1,3}\.\d{1,3}$/).optional(),
    text: z.string().max(32_000),
  })
  .strict();

/**
 * POST /api/desktop/log — «ابعت السجل» of the Windows program (D336). Open to the program (it may not be signed in: the log is for a program that could not open) and for that reason small and bounded:
 * a JSON body of at most 40 KB, ten logs an hour for the whole site, nothing is stored when the text carries private data, and what is stored is ONE alert for the owner (the log's last part as plain text).
 * It reads nothing, changes no setting and returns only «ok».
 */
export async function POST(req: Request) {
  // a body that declares itself too big is refused before it is read
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return NextResponse.json({ error: "السجل فاضي أو كبير" }, { status: 413 });
  const raw = await req.text().catch(() => "");
  if (!raw || raw.length > MAX_BODY) return NextResponse.json({ error: "السجل فاضي أو كبير" }, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "مش JSON" }, { status: 400 });
  }
  const p = Body.safeParse(json);
  if (!p.success) return NextResponse.json({ error: "شكل السجل مش صح" }, { status: 400 });
  const head = `سجل من برنامج الكمبيوتر (${p.data.app} ${p.data.version} · ${p.data.os}${p.data.electron ? ` · electron ${p.data.electron}` : ""})`;
  // the last part of the log, with anything that looks like a phone, an e-mail or a key masked (the rest of the log stays readable: the owner needs to see why it failed)
  const text = `${head}\n${maskPrivate(p.data.text.slice(-4000))}`;
  // `info`, not `warn`: it is not an alarm (nothing sends it to Telegram or the phone, and it does not take a place on the first screen); the owner finds it in the alerts
  const mine = await db.alert.create({ data: { kind: KIND, tone: "info", text, href: "/settings" }, select: { id: true } });
  // the cap is checked AFTER the row exists, so a burst of parallel calls cannot all pass the count: the ones over the cap remove their own row
  const since = new Date(Date.now() - 3_600_000);
  if ((await db.alert.count({ where: { kind: KIND, createdAt: { gte: since } } })) > MAX_PER_HOUR) {
    await db.alert.delete({ where: { id: mine.id } }).catch(() => undefined);
    return NextResponse.json({ error: "وصلت سجلات كتير بآخر ساعة" }, { status: 429 });
  }
  return NextResponse.json({ ok: true });
}

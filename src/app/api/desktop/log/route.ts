import { NextResponse } from "next/server";
import { z } from "zod";
import { refuseIfPrivate } from "@/core/refuse-private";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/** the most the site takes in one hour from the program (a flood is dropped, never stored) and the most one log may weigh */
const MAX_PER_HOUR = 10;
const MAX_BODY = 40_000;
const KIND = "desktop.log";

const Body = z
  .object({
    app: z.string().trim().max(40),
    version: z.string().trim().max(30),
    os: z.string().trim().max(80),
    electron: z.string().trim().max(30).optional(),
    text: z.string().max(32_000),
  })
  .strict();

/**
 * POST /api/desktop/log — «ابعت السجل» of the Windows program (D336). Open to the program (it may not be signed in: the log is for a program that could not open) and for that reason small and bounded:
 * a JSON body of at most 40 KB, ten logs an hour for the whole site, nothing is stored when the text carries private data, and what is stored is ONE alert for the owner (the log's last part as plain text).
 * It reads nothing, changes no setting and returns only «ok».
 */
export async function POST(req: Request) {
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
  const since = new Date(Date.now() - 3_600_000);
  if ((await db.alert.count({ where: { kind: KIND, createdAt: { gte: since } } })) >= MAX_PER_HOUR) return NextResponse.json({ error: "وصلت سجلات كتير بآخر ساعة" }, { status: 429 });
  const head = `سجل من برنامج الكمبيوتر (${p.data.app} ${p.data.version} · ${p.data.os}${p.data.electron ? ` · electron ${p.data.electron}` : ""})`;
  // a log is plain lines the program wrote: if anything in it looks like a phone, an e-mail or a key, the text is dropped and only the head is kept
  const refused = refuseIfPrivate(head, p.data.text);
  const text = refused ? `${head}\n(النص ما انحفظ: فيه شي بيشبه بيانات خاصة)` : `${head}\n${p.data.text.slice(-4000)}`;
  await db.alert.create({ data: { kind: KIND, tone: "warn", text, href: "/settings" } });
  return NextResponse.json({ ok: true });
}

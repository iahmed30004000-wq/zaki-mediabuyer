import { NextResponse } from "next/server";
import { z } from "zod";
import { BANK_COUNTRIES, bankOf, MAX_RANGES, MAX_WORDS } from "@/core/bank-table";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { getSetting, setSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

/** GET /api/bank — the owner's settings of the bank table «البنك» (the sheets, the words, the limits, the archived ranges). Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json(bankOf(await getSetting("bank.table")));
  } catch (e) {
    return errorResponse(e);
  }
}

const Words = z.array(z.string().trim().min(1).max(40)).max(MAX_WORDS);
const Num = z.number().positive().max(1_000_000).nullable();
const Body = z
  .object({
    sheets: z.object({ SY: z.string().trim().max(200).nullable(), JO: z.string().trim().max(200).nullable() }).strict(),
    columns: z.object({ number: z.string().trim().min(1).max(60), product: z.string().trim().min(1).max(60), status: z.string().trim().min(1).max(60) }).strict(),
    words: z.object({ fresh: Words, running: Words, done: Words, ignore: Words.default([]) }).strict(),
    archived: z.record(z.string().regex(/^[A-Za-z0-9]{1,12}$/), z.array(z.tuple([z.number().int().min(0).max(1_000_000), z.number().int().min(0).max(1_000_000)])).max(MAX_RANGES)).refine((o) => Object.keys(o).length <= 60),
    wrongedLimit: Num,
    wrongedHours: z.number().min(1).max(8760).nullable().optional(),
    successLimit: Num,
    pixelFactor: Num,
    wrongedTimes: z.number().int().min(1).max(10).nullable(),
  })
  .strict();

/** PUT /api/bank — the owner types the sheets, the words and the limits. Every number may stay empty (then the rows that need it say «—»). The old values stay in the setting's history. Owner only; nothing is written in the demo. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "الاختيار مش مضبوط");
    const d = b.data;
    for (const c of BANK_COUNTRIES) if (d.sheets[c] && !/^[A-Za-z0-9_-]{10,100}![^:]{1,80}$/.test(d.sheets[c]!) ) throw new HttpError(400, "الشيت بالشكل «المعرّف!اسم التبويب»");
    for (const [code, ranges] of Object.entries(d.archived)) for (const [a, z2] of ranges) if (a > z2) throw new HttpError(400, `مدى «${code}» مقلوب`);
    const upper = Object.keys(d.archived).map((k) => k.toUpperCase());
    if (new Set(upper).size !== upper.length) throw new HttpError(400, "رمز منتج مكرّر بالمدى");
    // an older open screen sends no hours: the stored number is kept (absent is «leave it», only an explicit null clears it)
    const kept = d.wrongedHours === undefined ? bankOf(await getSetting("bank.table")).wrongedHours : d.wrongedHours;
    const next = bankOf({ ...d, wrongedHours: kept, archived: Object.fromEntries(Object.entries(d.archived).map(([k, v]) => [k.toUpperCase(), v])) });
    await setSetting("bank.table", next, caller.id);
    return NextResponse.json({ ok: true, ...next });
  } catch (e) {
    return errorResponse(e);
  }
}

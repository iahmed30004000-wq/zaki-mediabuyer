import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { splitByCountries } from "@/server/country-split";
import { HttpError, errorResponse, requireCapability } from "@/server/auth";
import { RunRefused } from "@/server/workflows";

export const dynamic = "force-dynamic";

const Body = z
  .object({
    items: z.array(z.object({ type: z.enum(["job", "task"]), key: z.string().trim().min(1).max(80) }).strict()).min(1).max(20),
    /** the owner confirmed in the sheet: without it nothing runs */
    confirm: z.literal(true, { message: "لازم تأكيد قبل ما تنقسم" }),
  })
  .strict();

/** POST /api/country/split { items: [{type, key}], confirm: true } — splits each old task that says exactly two countries into two (one per country); the original is put away, never deleted. Owner only, audited. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true, done: 0, made: [], failed: [] });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "طلب غير مفهوم: " + parsed.error.issues.slice(0, 2).map((i) => i.message).join(" · "));
    try {
      return NextResponse.json({ ok: true, ...(await splitByCountries(parsed.data.items, { type: "user", id: caller.id })) });
    } catch (e) {
      if (e instanceof RunRefused) throw new HttpError(400, e.message);
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}

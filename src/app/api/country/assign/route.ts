import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { assignCountry } from "@/server/country-assign";
import { HttpError, errorResponse, requireCapability } from "@/server/auth";
import { RunRefused } from "@/server/workflows";

export const dynamic = "force-dynamic";

const Body = z
  .object({
    items: z.array(z.object({ type: z.enum(["job", "task"]), key: z.string().trim().min(1).max(80) }).strict()).min(1).max(300),
    country: z.string().trim().min(2).max(8),
  })
  .strict();

/** POST /api/country/assign { items: [{type, key}], country } — places jobs and person's tasks under ONE country (or «عام»). Owner only, audited. A refusal of one item is said for it; the rest still go. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true, done: 0, failed: [] });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "طلب غير مفهوم: " + parsed.error.issues.slice(0, 2).map((i) => i.message).join(" · "));
    try {
      return NextResponse.json({ ok: true, ...(await assignCountry(parsed.data.items, parsed.data.country, { type: "user", id: caller.id })) });
    } catch (e) {
      if (e instanceof RunRefused) throw new HttpError(400, e.message);
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}

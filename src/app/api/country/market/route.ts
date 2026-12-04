import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { confirmMarkets } from "@/server/market-confirm";
import { HttpError, errorResponse, requireCapability } from "@/server/auth";

export const dynamic = "force-dynamic";

const Body = z
  .object({
    items: z.array(z.object({ type: z.enum(["campaign", "product"]), key: z.string().trim().min(1).max(80), market: z.string().trim().min(2).max(8) }).strict()).min(1).max(300),
  })
  .strict();

/** POST /api/country/market { items: [{type, key, market}] } — writes the market the owner pressed confirm on (a suggestion) or picked by hand, for campaigns and products that have none. Owner only, audited. Never on Meta. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true, done: 0, failed: [] });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "طلب غير مفهوم: " + parsed.error.issues.slice(0, 2).map((i) => i.message).join(" · "));
    return NextResponse.json({ ok: true, ...(await confirmMarkets(parsed.data.items, { type: "user", id: caller.id })) });
  } catch (e) {
    return errorResponse(e);
  }
}

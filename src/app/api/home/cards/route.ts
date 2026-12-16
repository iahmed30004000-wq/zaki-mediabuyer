import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { audit } from "@/server/audit";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { buildEveningCard, buildMorningCard } from "@/jobs/site-cards";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ slot: z.enum(["morning", "evening"]) }).strict();
let busy = false;

/**
 * POST /api/home/cards — «ابنيها هلق» on the home (D342): builds «شو صار امبارح بالليل» (yesterday's figures) or «شو صار اليوم» (today's so far) from the site's own numbers and keeps it where the home reads it. Owner only, on demand. It reads what the
 * site already holds (spend, orders), calls no one, tells no one and writes one setting; a card built by hand replaces that day's card (the end-of-day build of «اليوم» is meant to, and its title says «لحد هلأ»).
 */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما في أرقام حقيقية");
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) throw new HttpError(400, "الطلب مش صحيح");
    if (busy) throw new HttpError(429, "عم تنبني هلق، استنى شوي");
    busy = true;
    try {
      const done = await (p.data.slot === "morning" ? buildMorningCard : buildEveningCard)(new Date(), true).catch((e: unknown) => {
        console.error("home card", e instanceof Error ? e.message : e);
        throw new HttpError(500, "ما قدرنا نبني البطاقة، جرّب كمان شوي");
      });
      await audit({ type: "user", id: caller.id }, "home.card_built", { type: "setting", id: "home.cards" }, { after: { slot: p.data.slot, day: done.day } }).catch(() => undefined);
      return NextResponse.json({ ok: true, day: done.day });
    } finally {
      busy = false;
    }
  } catch (e) {
    return errorResponse(e);
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireSignedIn } from "@/server/auth";
import { normalizeChoice } from "@/core/country-scope";
import { countryChoices } from "@/server/country";
import { saveLastCountry } from "@/server/country-last";

export const dynamic = "force-dynamic";
const Body = z.object({ country: z.string().min(2).max(8) }).strict();

/** PUT /api/me/country {country} — remembers this person's last country on the server (the header's switcher sends it after the cookie), so every device opens on it. Only a country the site offers (or «عام») is kept. */
export async function PUT(req: Request) {
  try {
    const caller = await requireSignedIn();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "طلب غير مفهوم");
    const options = await countryChoices();
    const choice = normalizeChoice(parsed.data.country);
    if (!choice || !options.some((o) => o.key === choice)) throw new HttpError(400, "هالبلد مش من البلدان المفتوحة");
    if (!caller.demo) await saveLastCountry(caller.id, choice);
    return NextResponse.json({ ok: true, country: choice });
  } catch (e) {
    return errorResponse(e);
  }
}

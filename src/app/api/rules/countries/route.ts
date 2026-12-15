import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { CountryRuleError, loadCountryOverrides, saveCountryOverride } from "@/server/country-rules";
import { isDemo } from "@/core/readiness";

export const dynamic = "force-dynamic";

const Body = z.object({ country: z.string().regex(/^[A-Z]{2}$/), override: z.record(z.string(), z.unknown()).nullable() }).strict();

/** GET /api/rules/countries — each country's saved overrides over the base rules (empty = every country judged by the base). */
export async function GET() {
  try {
    await requireCapability("ads.view");
    return NextResponse.json({ countries: await loadCountryOverrides() });
  } catch (e) {
    return errorResponse(e);
  }
}

/** PUT /api/rules/countries — the owner sets (or clears, with `null`) one country's own rules, e.g. the number it is judged by. Logged. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "طلب غير مفهوم");
    try {
      return NextResponse.json({ ok: true, countries: await saveCountryOverride(parsed.data.country, parsed.data.override, caller.id) });
    } catch (e) {
      if (e instanceof CountryRuleError) throw new HttpError(400, e.message);
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}

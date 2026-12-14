import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { saveStaffNames, staffNamesView } from "@/server/ai-staff";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const Body = z.object({ mode: z.enum(["codes", "names"]), confirmed: z.boolean().optional() });

/** GET /api/ai-staff-names — what the model reads instead of each staff member, and which of the two the owner chose. Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json(await staffNamesView(), { headers: NO_STORE });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/ai-staff-names {mode: "codes" | "names", confirmed?} — «بالأسماء» needs `confirmed: true`; back to codes needs nothing. Owner only, logged. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "اختار أكواد أو أسماء");
    return NextResponse.json(await saveStaffNames(parsed.data, caller.id), { headers: NO_STORE });
  } catch (e) {
    return errorResponse(e);
  }
}

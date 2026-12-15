import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { isDemo } from "@/core/readiness";
import { isEditable, MAX_ITEMS_LIMIT } from "@/core/who-executes";
import { saveChoice } from "@/server/who-executes";

const Body = z.object({
  kind: z.string(),
  mode: z.enum(["level", "own", "own_except", "suggest"]),
  maxItems: z.number().int().min(1).max(MAX_ITEMS_LIMIT).optional(),
});

/**
 * POST /api/autonomy/choices — the owner says who does ONE kind of action (step 12 · «مين بينفّذ»): the site by itself, the site by itself except above a limit, or the site only proposes.
 * The owner only. A locked kind (customer audience, above-cap, connecting an asset, the safety net) is refused. The log carries before and after, and says «widened» when the choice lets more run by itself.
 */
export async function POST(req: Request) {
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "طلب غير مفهوم");
    const caller = await requireCapability("owner_only");
    const { kind, mode, maxItems } = parsed.data;
    if (!isEditable(kind)) throw new HttpError(409, "هالإجراء ما بيتغيّر — قراره ثابت");
    if (mode === "own_except" && maxItems === undefined) throw new HttpError(400, "اكتب الحد (كم بند بالتغيير)");
    if (isDemo(process.env)) return NextResponse.json({ ok: true, demo: true });
    const r = await saveChoice(kind, mode === "own_except" ? { mode, maxItems } : { mode }, caller.id);
    return NextResponse.json({ ok: true, choice: r.after, widens: r.widens });
  } catch (e) {
    return errorResponse(e);
  }
}

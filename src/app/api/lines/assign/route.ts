import { NextResponse } from "next/server";
import { z } from "zod";
import { LINES_PER_TASK } from "@/core/business-lines";
import { isDemo } from "@/core/readiness";
import { HttpError, errorResponse, requireCapability } from "@/server/auth";
import { MAX_ASSIGN, assignLines } from "@/server/line-assign";
import { RunRefused } from "@/server/workflows";

export const dynamic = "force-dynamic";

const Body = z
  .object({
    keys: z.array(z.string().trim().min(1).max(80)).min(1).max(MAX_ASSIGN),
    lines: z.array(z.string().trim().min(1).max(40)).min(1).max(LINES_PER_TASK),
  })
  .strict();

/** POST /api/lines/assign { keys, lines } — «بدها خط»: puts the line(s) (or «عام») on the tasks that have none. Owner only, audited per task; a refusal of one is said for it and the rest still go. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true, done: 0, failed: [] });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "طلب غير مفهوم: " + parsed.error.issues.slice(0, 2).map((i) => i.message).join(" · "));
    try {
      return NextResponse.json({ ok: true, ...(await assignLines(parsed.data.keys, parsed.data.lines, { type: "user", id: caller.id })) });
    } catch (e) {
      if (e instanceof RunRefused) throw new HttpError(400, e.message);
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}

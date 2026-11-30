import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { RuleBody, RuleRefused, createSentenceRule, listSentenceRules } from "@/server/sentence-rules";

export const dynamic = "force-dynamic";

/** GET /api/rules/sentences — the rules as sentences (the owner's). */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json({ rules: await listSentenceRules() });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/rules/sentences { kind, segs, then?, scope?, enabled? } — a new rule. A rule that is not sound, or contradicts one that is on, is refused (409) and the answer names that one. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const parsed = RuleBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "القاعدة مش مفهومة");
    try {
      return NextResponse.json({ ok: true, rule: await createSentenceRule(parsed.data, { type: "user", id: caller.id }) }, { status: 201 });
    } catch (e) {
      if (e instanceof RuleRefused) return NextResponse.json({ ok: false, error: e.message, conflicts: e.conflicts }, { status: e.conflicts.length ? 409 : 400 });
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}

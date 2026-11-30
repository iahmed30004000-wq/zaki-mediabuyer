import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { RulePatch, RuleRefused, copySentenceRule, deleteSentenceRule, updateSentenceRule } from "@/server/sentence-rules";

export const dynamic = "force-dynamic";

const refusal = (e: RuleRefused) => NextResponse.json({ ok: false, error: e.message, conflicts: e.conflicts }, { status: e.conflicts.length ? 409 : 400 });

/** PATCH /api/rules/sentences/:id — a word changed, the switch, the scope. Checked as a whole: a change that makes it contradict a rule that is on is refused (409) and names it. */
export async function PATCH(req: Request, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const { id } = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const parsed = RulePatch.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "القاعدة مش مفهومة");
    try {
      const rule = await updateSentenceRule(id, parsed.data, { type: "user", id: caller.id });
      if (!rule) throw new HttpError(404, "القاعدة مش موجودة");
      return NextResponse.json({ ok: true, rule });
    } catch (e) {
      if (e instanceof RuleRefused) return refusal(e);
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/rules/sentences/:id — a copy of it, switched off. */
export async function POST(_req: Request, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const { id } = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const rule = await copySentenceRule(id, { type: "user", id: caller.id });
    if (!rule) throw new HttpError(404, "القاعدة مش موجودة");
    return NextResponse.json({ ok: true, rule }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}

/** DELETE /api/rules/sentences/:id — the rule is gone (the screen keeps it for «تراجع» and sends it again if the owner takes it back). */
export async function DELETE(_req: Request, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const { id } = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    if (!(await deleteSentenceRule(id, { type: "user", id: caller.id }))) throw new HttpError(404, "القاعدة مش موجودة");
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { GENERAL } from "@/core/country-scope";
import { selectedCountry } from "@/server/country";
import { GoalBody, GoalRefused, createGoal, listGoals } from "@/server/goals";

export const dynamic = "force-dynamic";

/** GET /api/goals — the goals that are on, with how far each is (the ones counted in money only with `money.view`). */
export async function GET(req: Request) {
  try {
    await requireCapability("work.view");
    const all = new URL(req.url).searchParams.get("all") === "1";
    return NextResponse.json({ goals: await listGoals({ includeOff: all }) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/goals { name, counts, target, period, … } — a new goal (the owner's). */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const parsed = GoalBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues.find((i) => i.path[0] === "scope")?.message ?? "الهدف مش مفهوم");
    try {
      // T11 · D181: a goal made on the site starts with the country the person is looking at, so it stays on that screen
      const here = await selectedCountry();
      const scope = parsed.data.scope ?? (here === GENERAL ? "all" : `country:${here}`);
      return NextResponse.json({ ok: true, ...(await createGoal({ ...parsed.data, scope }, { type: "user", id: caller.id })) }, { status: 201 });
    } catch (e) {
      if (e instanceof GoalRefused) return NextResponse.json({ ok: false, error: e.message }, { status: 400 });
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}

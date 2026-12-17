import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { prepareGroupBuild, proposeGroupBuild } from "@/server/group-build";

export const dynamic = "force-dynamic";

const Body = z
  .strictObject({
    adSetId: z.string().regex(/^\d{5,25}$/, "رقم المجموعة مش صحيح"),
    message: z.string().trim().max(2000),
    title: z.string().trim().max(200),
    datasetMetaId: z.string().regex(/^\d{5,25}$/).optional(),
    /** false (or absent) = only say what would be built; true = ask the owner to approve it */
    confirm: z.boolean().optional(),
  });

/**
 * POST /api/ads/groups/build — «ابنِ مجموعة بديلة» for a stopped group. Without `confirm` it only answers what the new group would be made of (or what is missing); with `confirm` it writes ONE change that waits for the owner's press on the site.
 * Nothing reaches Meta from here; everything is created paused by the change itself and switched on after the read-back.
 */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("ads.propose");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "طلب غير مفهوم");
    const { confirm, ...input } = parsed.data;
    if (caller.demo) return NextResponse.json({ ok: true, demo: true });
    if (!confirm) {
      const prep = await prepareGroupBuild(input);
      return NextResponse.json(prep.ok ? { ok: true, summary: prep.summary } : { ok: false, problems: prep.problems, datasets: prep.datasets ?? [] }, { headers: { "Cache-Control": "no-store" } });
    }
    const out = await proposeGroupBuild(input, caller);
    return NextResponse.json({ ok: true, changeSetId: out.changeSet.id, state: out.changeSet.state, summary: out.summary }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

import { NextResponse } from "next/server";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { dryRunJob } from "@/server/dry-run";

export const dynamic = "force-dynamic";

/** POST /api/workflow/:key/try — «جرّبها»: who would do each piece, from where, which rules apply, what is missing. Reads only: nothing is touched, sent or asked. */
export async function POST(_req: Request, { params: paramsP }: { params: Promise<{ key: string }> }) {
  const { key } = await paramsP;
  try {
    await requireCapability("work.view");
    const r = await dryRunJob(key);
    if (!r) throw new HttpError(404, "المهمة مش موجودة");
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    return errorResponse(e);
  }
}

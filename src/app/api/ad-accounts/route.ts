import { NextResponse } from "next/server";
import { errorResponse, requireCapability } from "@/server/auth";
import { accountPermissionViews } from "@/server/account-permission";
import { refreshWriteMode } from "@/server/write-mode";

export const dynamic = "force-dynamic";

/** GET /api/ad-accounts — every ad account with its permission («قراءة» / «قراءة وكتابة») and whether real writing is open for the site. Owner only; never calls Meta. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    const [accounts, saved] = await Promise.all([accountPermissionViews(), refreshWriteMode()]);
    return NextResponse.json({ accounts, siteLive: saved.mode === "live" }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

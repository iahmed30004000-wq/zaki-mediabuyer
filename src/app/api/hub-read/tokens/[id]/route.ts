import { NextResponse } from "next/server";
import { isHubToken } from "@/core/hub-read";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { audit } from "@/server/audit";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/** DELETE /api/hub-read/tokens/:id — stops one of THESE tokens at once (the row stays, marked revoked). A token of another kind is «مش موجود» here. Owner only. */
export async function DELETE(_req: Request, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    const row = await db.apiToken.findUnique({ where: { id: params.id } });
    if (!row || !isHubToken(row.scopes)) throw new HttpError(404, "التوكن مش موجود");
    if (!row.revokedAt) await db.apiToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    if (!caller.demo) await audit({ type: "user", id: caller.id }, "hub.token_revoke", { type: "api_token", id: row.id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

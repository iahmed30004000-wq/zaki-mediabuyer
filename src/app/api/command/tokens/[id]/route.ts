import { NextResponse } from "next/server";
import { COMMAND_SCOPE } from "@/core/command-snapshot";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { audit } from "@/server/audit";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/** DELETE /api/command/tokens/:id — stops a «مركز القيادة» token at once. The row stays (who made it, when), marked revoked. Only a token of this door. */
export async function DELETE(_req: Request, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    const row = await db.apiToken.findUnique({ where: { id: params.id } });
    if (!row || !row.scopes.includes(COMMAND_SCOPE)) throw new HttpError(404, "التوكن مش موجود");
    if (!row.revokedAt) await db.apiToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    if (!caller.demo) await audit({ type: "user", id: caller.id }, "command.token_revoke", { type: "api_token", id: row.id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

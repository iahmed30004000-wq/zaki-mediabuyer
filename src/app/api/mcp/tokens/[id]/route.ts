import { NextResponse } from "next/server";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { z } from "zod";
import { MCP_SCOPES, isMcpToken } from "@/core/token-scopes";
import { audit } from "@/server/audit";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/** DELETE /api/mcp/tokens/:id — stops a Claude token at once. The row stays (who made it, when), marked revoked. */
export async function DELETE(_req: Request, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    const row = await db.apiToken.findUnique({ where: { id: params.id } });
    if (!row || !(isMcpToken(row.scopes) || row.scopes.includes("handoff"))) throw new HttpError(404, "التوكن مش موجود");
    if (!row.revokedAt) await db.apiToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    if (!caller.demo) await audit({ type: "user", id: caller.id }, "mcp.token_revoke", { type: "api_token", id: row.id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

const Patch = z.object({ add: z.array(z.enum(MCP_SCOPES)).min(1).max(MCP_SCOPES.length) }).strict();

/**
 * PATCH /api/mcp/tokens/:id — the owner ADDS finer doors to a token he already made (the server merges them with what the token holds, so a stale screen cannot undo a newer change; to take a door away he stops the token and makes a new one).
 * Used to give Muse's token `mcp:jobs` (it may send its own map of jobs, `push_jobs`, and no ad numbers) without making a new key. Owner only, audited with the list before and after. A stopped token, a token of a connector (OAuth),
 * a queue token and the old full `mcp` are not touched.
 */
export async function PATCH(req: Request, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    if (caller.demo) throw new HttpError(403, "بلا تسجيل دخول ما بيتغيّر توكن");
    const b = Patch.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "الباب اللي بدك تضيفو مش معروف");
    const row = await db.apiToken.findUnique({ where: { id: params.id } });
    if (!row || row.oauthClientId || !isMcpToken(row.scopes)) throw new HttpError(404, "التوكن مش موجود");
    if (row.revokedAt) throw new HttpError(409, "التوكن موقّف");
    if (row.scopes.includes("mcp")) throw new HttpError(409, "هالتوكن عندو كل الأدوات أصلاً");
    const scopes = [...new Set([...row.scopes, ...b.data.add])];
    await db.apiToken.update({ where: { id: row.id }, data: { scopes } });
    await audit({ type: "user", id: caller.id }, "mcp.token_scopes", { type: "api_token", id: row.id }, { before: { scopes: row.scopes }, after: { scopes } });
    return NextResponse.json({ ok: true, scopes });
  } catch (e) {
    return errorResponse(e);
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { COMMAND_SCOPE } from "@/core/command-snapshot";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { hashToken, newToken } from "@/server/api-token";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { appOrigin } from "@/server/env";

export const dynamic = "force-dynamic";

const Body = z.object({ name: z.string().trim().min(1).max(60) });
const MAX_LIVE = 5;

/** GET /api/command/tokens — the tokens of «مركز القيادة» (never the secret part) and the address to give it. Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    const tokens = await db.apiToken.findMany({ where: { scopes: { has: COMMAND_SCOPE } }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, prefix: true, lastUsedAt: true, revokedAt: true, createdAt: true } });
    return NextResponse.json({ tokens, url: `${appOrigin()}/api/v1/command/snapshot` });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/command/tokens — a new read-only token (scope `command.read`). The whole token is in THIS answer only; the database keeps its sha256. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (caller.demo) throw new HttpError(403, "بلا تسجيل دخول ما بينعمل توكن");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "اكتب اسم للتوكن (مثلاً «مركز القيادة»)");
    if ((await db.apiToken.count({ where: { revokedAt: null, scopes: { has: COMMAND_SCOPE } } })) >= MAX_LIVE) throw new HttpError(409, `عندك ${MAX_LIVE} توكنات شغّالة لمركز القيادة — وقّف واحد قبل ما تعمل جديد`);
    const token = newToken("mbc_");
    const row = await db.apiToken.create({ data: { name: parsed.data.name, scopes: [COMMAND_SCOPE], tokenHash: hashToken(token), prefix: token.slice(0, 10), createdById: caller.id } });
    await audit({ type: "user", id: caller.id }, "command.token_create", { type: "api_token", id: row.id }, { after: { name: row.name, scopes: row.scopes } });
    return NextResponse.json({ id: row.id, token, url: `${appOrigin()}/api/v1/command/snapshot` });
  } catch (e) {
    return errorResponse(e);
  }
}

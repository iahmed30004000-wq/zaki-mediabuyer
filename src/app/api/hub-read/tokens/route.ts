import { NextResponse } from "next/server";
import { z } from "zod";
import { HUB_PREFIX, HUB_SCOPES, MAX_LIVE_TOKENS } from "@/core/hub-read";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { hashToken, newToken } from "@/server/api-token";
import { audit } from "@/server/audit";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

const Body = z.object({ name: z.string().trim().min(1).max(60), doors: z.array(z.enum(HUB_SCOPES)).min(1).max(HUB_SCOPES.length), days: z.number().int().min(1).max(365).optional() }).strict();

/** POST /api/hub-read/tokens — a token for ONE other system (its own prefix, only the doors the owner ticks). The whole token is in THIS answer only; the database keeps its sha256. Owner only. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (caller.demo) throw new HttpError(403, "بلا تسجيل دخول ما بينعمل توكن");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues.some((i) => i.path[0] === "days") ? "عدد الأيام لازم يكون رقم صحيح من 1 لـ 365" : "اكتب اسم النظام واختار الباب");
    if ((await db.apiToken.count({ where: { revokedAt: null, scopes: { hasSome: [...HUB_SCOPES] }, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } })) >= MAX_LIVE_TOKENS) throw new HttpError(409, `عندك ${MAX_LIVE_TOKENS} توكنات شغّالة — وقّف واحد قبل ما تعمل جديد`);
    const token = newToken(HUB_PREFIX);
    const scopes = [...new Set(parsed.data.doors)];
    const row = await db.apiToken.create({ data: { name: parsed.data.name, scopes, tokenHash: hashToken(token), prefix: token.slice(0, 10), createdById: caller.id, expiresAt: parsed.data.days ? new Date(Date.now() + parsed.data.days * 86_400_000) : null } });
    await audit({ type: "user", id: caller.id }, "hub.token_create", { type: "api_token", id: row.id }, { after: { name: row.name, scopes: row.scopes, days: parsed.data.days ?? null } });
    return NextResponse.json({ id: row.id, token });
  } catch (e) {
    return errorResponse(e);
  }
}

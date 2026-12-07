import { NextResponse } from "next/server";
import { z } from "zod";
import { folderKey, normalizeFolderMap, withPick } from "@/core/folder-map";
import { isDemo } from "@/core/readiness";
import { audit } from "@/server/audit";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { db } from "@/server/db";
import { forget } from "@/server/memo";
import { mutateSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

const Body = z.object({ folder: z.string().trim().min(1).max(200), code: z.string().trim().min(1).max(60).nullable() }).strict();

/**
 * PUT /api/drive/folder-product `{ folder, code }` — the owner picks the product a Drive folder belongs to (D233), or `code: null` to take the choice away. Owner only; audited; the product must exist.
 * It changes nothing on Drive and nothing at Meta: the next Drive scan reads the choice.
 */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success || !folderKey(parsed.data.folder)) throw new HttpError(400, "المجلد أو المنتج مش مفهوم");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const { folder, code } = parsed.data;
    if (code && !(await db.productEconomics.findUnique({ where: { productCode: code }, select: { productCode: true } }))) throw new HttpError(404, "ما لقينا هالمنتج");
    await mutateSetting("drive.folder_products", async (current) => ({ value: withPick(normalizeFolderMap(current), folder, code), result: null }), caller.id);
    forget("numbers:");
    await audit({ type: "user", id: caller.id }, "drive.folder_product", { type: "drive_folder", id: folder.slice(0, 120) }, { after: { code } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

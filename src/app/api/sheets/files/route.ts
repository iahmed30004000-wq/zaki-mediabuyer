import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { can } from "@/core/roles";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { SheetFilesError, loadSheetFiles, saveSheetFiles } from "@/server/sheet-files";

export const dynamic = "force-dynamic";

const Body = z.object({ files: z.array(z.object({ key: z.string().nullable().optional(), label: z.string().max(60), url: z.string().max(500).nullable().optional() }).strict()).max(40) }).strict();

/** GET /api/sheets/files — the list of sheet files: the names for anybody who can see tasks (what the file picker shows), the links for the owner only (the sheets are his). */
export async function GET() {
  try {
    const caller = await requireCapability("tasks.own");
    const files = await loadSheetFiles();
    return NextResponse.json({ files: can(caller.role, "owner_only") ? files : files.map((f) => ({ ...f, url: null })) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** PUT /api/sheets/files — the owner saves the whole list (add, rename, re-link, remove, reorder). Logged. The site never reads or writes a sheet. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "طلب غير مفهوم");
    try {
      return NextResponse.json({ ok: true, files: await saveSheetFiles(parsed.data.files, caller.id) });
    } catch (e) {
      if (e instanceof SheetFilesError) throw new HttpError(400, e.message);
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}

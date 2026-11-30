import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { boundaryOf, MultipartError, readMultipart } from "@/server/multipart";
import { MAX_WORLD_IMAGE_BYTES, saveWorldImage, worldFilesDir } from "@/server/world-upload";

export const dynamic = "force-dynamic";

/** what the multipart framing adds on top of the picture */
const SLACK_BYTES = 64 * 1024;

/**
 * POST /api/world/upload — one picture (multipart, one part `file`, PNG or WebP by its first bytes, ≤ 1 MB) into the site's own storage; answers `WorldUploadAnswer`.
 * The body is streamed (never buffered whole) and cut off at the limit. The owner's only.
 */
export async function POST(req: Request) {
  const tmp = path.join(worldFilesDir(), `${randomUUID()}.upload`);
  try {
    await requireCapability("owner_only");
    const boundary = boundaryOf(req.headers.get("content-type"));
    if (!boundary || !req.body) throw new HttpError(400, "ابعت الصورة بجزء اسمه file");
    if (Number(req.headers.get("content-length") ?? 0) > MAX_WORLD_IMAGE_BYTES + SLACK_BYTES) throw new HttpError(413, "الصورة أكبر من ميغا — صغّرها وجرّب");
    // a folder the site cannot write to (a read-only container, a volume that is not mounted) says so in plain words, not «صار خطأ»
    try {
      await mkdir(worldFilesDir(), { recursive: true });
    } catch {
      throw new HttpError(500, "ما قدرت أحفظ الصورة — مجلد التخزين بالسيرفر مش شغّال. خبّر اللي بيدير الموقع ليربط مجلد تخزين دائم.");
    }
    let parts;
    try {
      parts = await readMultipart(Readable.fromWeb(req.body as never), boundary, { fileField: "file", filePath: tmp, maxFileBytes: MAX_WORLD_IMAGE_BYTES, maxFieldBytes: 1024 });
    } catch (e) {
      if (e instanceof MultipartError) throw new HttpError(e.code === "file_too_large" ? 413 : 400, e.code === "file_too_large" ? "الصورة أكبر من ميغا — صغّرها وجرّب" : "الطلب مش مفهوم — ابعت الصورة بجزء اسمه file");
      throw e;
    }
    if (!parts.file || parts.file.bytes === 0) throw new HttpError(400, "ما وصلت صورة");
    const saved = await saveWorldImage(await readFile(tmp));
    if ("error" in saved) throw new HttpError(saved.error.includes("حفظ") ? 500 : 415, saved.error);
    return NextResponse.json({ ok: true, url: `/api/world/files/${saved.id}.${saved.ext}` });
  } catch (e) {
    return errorResponse(e);
  } finally {
    // a cleanup that fails (the folder was never there) must not replace the answer
    await rm(tmp, { force: true }).catch(() => undefined);
  }
}

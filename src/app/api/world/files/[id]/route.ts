import { NextResponse } from "next/server";
import { errorResponse, requireCapability } from "@/server/auth";
import { parseFileName, readWorldImage } from "@/server/world-upload";

export const dynamic = "force-dynamic";

/** GET /api/world/files/<id>.png — an uploaded picture from the site's database (an old file on disk is copied in on first view). The name must be exactly `<a-z0-9_->.png|webp`; the type is the stored one, never sniffed by the browser; cached for good (the name is the picture's hash). */
export async function GET(_req: Request, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const { id } = await paramsP;
  try {
    await requireCapability("work.view");
  } catch (e) {
    return errorResponse(e);
  }
  const name = parseFileName(id) ? id : null;
  const file = name ? await readWorldImage(name) : null;
  if (!file) return new NextResponse(null, { status: 404 });
  return new NextResponse(Buffer.from(file.bytes), { headers: { "content-type": file.type, "x-content-type-options": "nosniff", "cache-control": "public, max-age=31536000, immutable", "content-length": String(file.bytes.length) } });
}

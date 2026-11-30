/**
 * LANE W5-upload-api — the client-side resize of a picture before it is sent: at most 512 px high, encoded as WebP (a PNG when the browser cannot) so a stored picture is small. Pure sizing in `fitHeight` (tested), the canvas work in `resizeToWebp`.
 */

/** The size the picture is drawn at: the same shape, at most `maxH` high, never bigger than it is. Whole pixels, at least 1. */
export function fitHeight(w: number, h: number, maxH = 512): { w: number; h: number } {
  if (!(w > 0) || !(h > 0) || !(maxH > 0) || !Number.isFinite(w + h + maxH)) return { w: 1, h: 1 };
  if (h <= maxH) return { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
  return { w: Math.max(1, Math.round((w * maxH) / h)), h: Math.max(1, Math.round(maxH)) };
}

/** the biggest a compressed picture may be before the next, lower quality is tried (the server keeps at most 400 KB) */
const TARGET_BYTES = 380 * 1024;
/** WebP qualities tried in order, the first one that fits is sent */
export const WEBP_QUALITIES = [0.85, 0.7, 0.5] as const;

/** In the browser: reads any picture the browser can open, shrinks it to `maxH` high at most, and gives back a WebP (a PNG when the browser cannot make WebP). Throws a plain sentence when it can not. */
export async function resizeToWebp(file: Blob, maxH = 512): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("هاي مش صورة بقدر أفتحها");
  }
  try {
    const { w, h } = fitHeight(bitmap.width, bitmap.height, maxH);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("المتصفح ما قدر يجهّز الصورة");
    g.imageSmoothingQuality = "high";
    g.drawImage(bitmap, 0, 0, w, h);
    let out: Blob | null = null;
    for (const q of WEBP_QUALITIES) {
      out = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/webp", q));
      // a browser that cannot encode WebP answers with a PNG (its quality is ignored): one try is enough
      if (!out || out.type !== "image/webp" || out.size <= TARGET_BYTES) break;
    }
    if (!out || (out.type !== "image/webp" && out.type !== "image/png")) out = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
    if (!out) throw new Error("المتصفح ما قدر يجهّز الصورة");
    return out;
  } finally {
    bitmap.close();
  }
}


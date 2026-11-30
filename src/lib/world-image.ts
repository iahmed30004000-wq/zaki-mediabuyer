/**
 * LANE W5-upload-api — the client-side resize of a picture before it is sent: at most 512 px high, PNG. Pure sizing in `fitHeight` (tested), the canvas work in `resizeToPng`.
 * STUB from Phase 0: `fitHeight` keeps the size, `resizeToPng` returns the file as it is. Owned paths: this file, `tests/world-image.test.ts`.
 */
export function fitHeight(w: number, h: number, maxH = 512): { w: number; h: number } {
  void maxH;
  return { w, h };
}

export async function resizeToPng(file: Blob, maxH = 512): Promise<Blob> {
  void maxH;
  return file;
}

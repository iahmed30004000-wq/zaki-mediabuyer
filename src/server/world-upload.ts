/** LANE W5-upload-api — keeps an uploaded picture (checks type, size, magic bytes; names it by hash) in the site's storage and reads it back. STUB from Phase 0. */
export async function saveWorldImage(_bytes: Uint8Array): Promise<{ id: string; ext: "png" | "webp" } | { error: string }> {
  void _bytes;
  return { error: "رفع الصور لسا ما اشتغل" };
}
export async function readWorldImage(_id: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  void _id;
  return null;
}

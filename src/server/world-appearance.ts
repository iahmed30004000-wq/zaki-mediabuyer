/** LANE W5-upload-api — writes the picture / logo of a desk or a room (and checks the address is one of the site's own: `isWorldImage`). STUB from Phase 0. */
import type { WorldAppearanceInput } from "@/core/world";

export async function saveAppearance(_input: WorldAppearanceInput): Promise<{ ok: true } | { ok: false; error: string }> {
  void _input;
  return { ok: false, error: "حفظ الشكل لسا ما اشتغل" };
}

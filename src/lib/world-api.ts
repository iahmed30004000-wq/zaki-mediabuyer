/**
 * WORLD · Phase 0 — THE CLIENT SIDE OF THE PICTURES: the pickers call these; the server lane W5-upload-api answers them. Every call goes through `src/lib/call.ts`. Owned by Phase 0 only.
 */
import type { WorldAppearanceInput, WorldUploadAnswer } from "@/core/world";
import { callJson, safeFetch, type CallResult } from "./call";

/** Sends one picture (already resized and compressed, see `world-image.ts`) and gets the address of the site's own copy. */
export async function uploadWorldImage(file: Blob): Promise<CallResult<WorldUploadAnswer>> {
  const form = new FormData();
  form.append("file", file, file.type === "image/webp" ? "image.webp" : "image.png");
  const r = await safeFetch("/api/world/upload", { method: "POST", body: form });
  const data = (await r.json().catch(() => null)) as WorldUploadAnswer | null;
  const sentence = (data as { error?: unknown } | null)?.error;
  return { ok: r.ok, status: r.status, data, error: r.ok ? null : typeof sentence === "string" && sentence ? sentence : `صار خطأ (${r.status})`, offline: r.headers.get("x-offline") === "1" };
}

/** Saves a desk's picture or logo, or a room's logo. */
export function saveWorldAppearance(input: WorldAppearanceInput): Promise<CallResult<{ ok: true }>> {
  return callJson<{ ok: true }>("/api/world/appearance", { method: "PATCH", body: input });
}

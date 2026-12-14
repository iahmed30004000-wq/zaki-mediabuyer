import { callJson } from "./call";

export type CardPress = { ok: true; did: string; href: string | null } | { ok: false; error: string; offline: boolean };

/** one press of a decision button, through the one door that fetches (`call.ts`): the answer in the effect's own words, or the sentence the door refused with */
export async function pressCard(cardId: string, button: string, fetchImpl?: typeof fetch): Promise<CardPress> {
  const r = await callJson<{ did?: string; href?: string | null }>("/api/results/press", { method: "POST", body: { cardId, button } }, fetchImpl);
  if (!r.ok) return { ok: false, error: r.error ?? "صار خطأ", offline: r.offline };
  const href = r.data?.href;
  // a link back is only ever one of this site's own pages
  return { ok: true, did: r.data?.did ?? "تمّ", href: ownPath(href) };
}

/** a page of THIS site and nothing else: one slash and then a plain path (a browser reads `/\\x` and `/<tab>/x` as another address) */
export function ownPath(href: unknown): string | null {
  if (typeof href !== "string" || !/^\/[A-Za-z0-9_-]/.test(href)) return null;
  try {
    const u = new URL(href, "https://own.invalid");
    return u.origin === "https://own.invalid" ? href : null;
  } catch {
    return null;
  }
}

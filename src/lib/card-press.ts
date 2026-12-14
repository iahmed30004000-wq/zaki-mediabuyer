import { callJson } from "./call";

export type CardPress = { ok: true; did: string; href: string | null } | { ok: false; error: string };

/** one press of a decision button, through the one door that fetches (`call.ts`): the answer in the effect's own words, or the sentence the door refused with */
export async function pressCard(cardId: string, button: string, fetchImpl?: typeof fetch): Promise<CardPress> {
  const r = await callJson<{ did?: string; href?: string | null }>("/api/results/press", { method: "POST", body: { cardId, button } }, fetchImpl);
  if (!r.ok) return { ok: false, error: r.error ?? "صار خطأ" };
  const href = r.data?.href;
  // a link back is only ever one of this site's own pages
  return { ok: true, did: r.data?.did ?? "تمّ", href: typeof href === "string" && /^\/(?!\/)/.test(href) ? href : null };
}

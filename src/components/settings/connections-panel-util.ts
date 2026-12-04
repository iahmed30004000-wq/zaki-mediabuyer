import { safeFetch } from "@/lib/call";

export const when = (iso: string) => new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

/** Every button of the list calls the site through `safeFetch` (never a bare fetch): a dropped network is a sentence, not a button stuck on «busy». */
export async function call(url: string, method: string, body?: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const r = await safeFetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const data = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: r.ok, data };
}

export const errorOf = (d: Record<string, unknown>) => (typeof d.error === "string" ? d.error : "صار خطأ، جرّب كمان مرة");

/** a list is written one per line (it is stored comma-separated) */
export const isList = (k: string): boolean => k === "hosts" || k === "names" || k === "chatids";

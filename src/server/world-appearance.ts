/** LANE W5-upload-api — writes the picture / logo of a desk or a room (and checks the address is one of the site's own: `isWorldImage`). */
import { isWorldImage, type WorldAppearanceInput } from "@/core/world";
import { audit } from "./audit";
import { db } from "./db";

type Parsed = { ok: true; value: WorldAppearanceInput } | { ok: false; error: string };

/** Pure: what the body may carry. Only `kind`, `key`, `avatarUrl`, `logoUrl`; the pictures are `null` (clear) or the site's own address; `avatarUrl` is for a desk only; at least one picture must be there. */
export function parseAppearance(raw: unknown): Parsed {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "طلب غير مفهوم" };
  const o = raw as Record<string, unknown>;
  if (Object.keys(o).some((k) => !["kind", "key", "avatarUrl", "logoUrl"].includes(k))) return { ok: false, error: "طلب غير مفهوم" };
  if (o.kind !== "desk" && o.kind !== "system") return { ok: false, error: "النوع لازم يكون مكتب أو غرفة" };
  if (typeof o.key !== "string" || !/^[A-Za-z0-9_.:-]{1,80}$/.test(o.key)) return { ok: false, error: "الاسم الداخلي مش مفهوم" };
  const value: WorldAppearanceInput = { kind: o.kind, key: o.key };
  for (const f of ["avatarUrl", "logoUrl"] as const) {
    const v = o[f];
    if (v === undefined) continue;
    if (v !== null && !isWorldImage(v)) return { ok: false, error: "الصورة لازم تكون من صور الموقع" };
    value[f] = v;
  }
  if (value.avatarUrl === undefined && value.logoUrl === undefined) return { ok: false, error: "ما في صورة لتنحفظ" };
  if (o.kind === "system" && value.avatarUrl !== undefined) return { ok: false, error: "الغرفة إلها شعار بس، مش صورة شخصية" };
  return { ok: true, value };
}

/** `by` is the owner's account id for the log. The row is found by its key; nothing is created here. */
export async function saveAppearance(input: unknown, by?: string): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const parsed = parseAppearance(input);
  if (!parsed.ok) return { ok: false, error: parsed.error, status: 400 };
  const { kind, key, avatarUrl, logoUrl } = parsed.value;
  const data = { ...(avatarUrl !== undefined ? { avatarUrl } : {}), ...(logoUrl !== undefined ? { logoUrl } : {}) };
  const who = by ? ({ type: "user", id: by } as const) : ({ type: "system" } as const);
  if (kind === "desk") {
    const row = await db.actor.findUnique({ where: { key } });
    if (!row) return { ok: false, error: "المكتب مش موجود بالدليل", status: 404 };
    await db.actor.update({ where: { key }, data });
    await audit(who, "world.appearance", { type: "actor", id: key }, { before: { avatarUrl: row.avatarUrl, logoUrl: row.logoUrl }, after: data });
  } else {
    const row = await db.systemRow.findUnique({ where: { key } });
    if (!row) return { ok: false, error: "الغرفة مش موجودة", status: 404 };
    await db.systemRow.update({ where: { key }, data });
    await audit(who, "world.appearance", { type: "system", id: key }, { before: { logoUrl: row.logoUrl }, after: data });
  }
  return { ok: true };
}

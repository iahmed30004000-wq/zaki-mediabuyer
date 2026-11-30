/**
 * THE SHIPPING COMPANIES OF THE SITE (audit fix A8, D120). A row appears by itself when the OMS names a courier on an order; the owner writes where its API
 * is. Only «has an API» rows have fields; «اختبر» is one status read of the newest parcel of that courier.
 */
import { z } from "zod";
import { LOGESTECHS_BASE, LogestechsError, readParcelStatus } from "@/adapters/logestechs";
import { courierWords } from "@/core/couriers";
import { audit } from "./audit";
import { HttpError } from "./auth";
import { db } from "./db";

const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)|\.local$|^[^.]+$/i;

/** An API address the site may call: https, a public host, nothing hidden in it. */
export function courierBase(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash || PRIVATE_HOST.test(u.hostname)) return null;
    return u.origin + u.pathname.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export const CourierInput = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    hasApi: z.boolean().optional(),
    baseUrl: z.string().trim().max(200).nullable().optional(),
    companyId: z.string().trim().regex(/^\d{0,12}$/, "رقم الشركة أرقام بس").nullable().optional(),
  })
  .strict();

export const COURIER_CODE = /^[A-Za-z0-9_-]{1,40}$/;

export async function listCouriers() {
  const [rows, parcels] = await Promise.all([db.courier.findMany({ orderBy: { name: "asc" } }), db.attributedOrder.groupBy({ by: ["courierCode"], where: { courierCode: { not: null }, isFake: false }, _count: { _all: true } })]);
  const count = new Map(parcels.map((p) => [p.courierCode, p._count._all]));
  return {
    defaultBase: LOGESTECHS_BASE,
    couriers: rows.map((c) => ({ code: c.code, name: c.name, hasApi: c.hasApi, baseUrl: c.baseUrl, companyId: c.companyId, fromOms: c.source === "oms", parcels: count.get(c.code) ?? 0, testOk: c.testOk, testNote: c.testNote, testedAt: c.testedAt?.toISOString() ?? null })),
  };
}

export async function saveCourier(code: string, raw: unknown, userId: string) {
  if (!COURIER_CODE.test(code)) throw new HttpError(400, "رمز الشركة حروف وأرقام وشرطة بس");
  const parsed = CourierInput.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "طلب غير مفهوم");
  const input = parsed.data;
  let baseUrl = input.baseUrl;
  if (baseUrl) {
    const ok = courierBase(baseUrl);
    if (!ok) throw new HttpError(400, "العنوان لازم https وعلى الإنترنت، بلا كلمة سر أو علامات");
    baseUrl = ok;
  }
  const old = await db.courier.findUnique({ where: { code } });
  if (!old && !input.name) throw new HttpError(400, "اكتب اسم الشركة");
  // the name and «has an API» of a courier the OMS named stay the OMS's
  const fromOms = old?.source === "oms";
  const data = {
    ...(fromOms ? {} : { ...(input.name ? { name: input.name } : {}), ...(input.hasApi === undefined ? {} : { hasApi: input.hasApi }) }),
    ...(input.baseUrl === undefined ? {} : { baseUrl: baseUrl || null }),
    ...(input.companyId === undefined ? {} : { companyId: input.companyId || null }),
    // a new address wipes what the old one answered
    testOk: null,
    testNote: null,
    testedAt: null,
  };
  await db.courier.upsert({ where: { code }, create: { code, name: input.name ?? code, hasApi: input.hasApi ?? false, ...data }, update: data });
  await audit({ type: "user", id: userId }, "courier.save", { type: "courier", id: code }, { after: { hasApi: data.hasApi ?? old?.hasApi ?? false } });
}

export async function testCourier(code: string, userId: string, fetchImpl?: typeof fetch): Promise<{ ok: boolean; message: string }> {
  const c = await db.courier.findUnique({ where: { code } });
  if (!c) throw new HttpError(404, "الشركة مش موجودة");
  if (!c.hasApi) return { ok: false, message: "هالشركة ما إلها API — أرقامها من حالات نظام الطلبات" };
  if (!c.companyId) return { ok: false, message: "اكتب «رقم الشركة» واحفظه أول" };
  const parcel = await db.attributedOrder.findFirst({ where: { courierCode: code, barcode: { not: null }, isFake: false }, orderBy: { createdAtOms: "desc" }, select: { barcode: true } });
  if (!parcel?.barcode) return { ok: false, message: "ما وصلنا ولا طرد برقم تتبّع لهالشركة من نظام الطلبات — بعد أول سحب جرّب" };
  let result: { ok: boolean; message: string };
  try {
    const r = await readParcelStatus({ baseUrl: c.baseUrl, companyId: c.companyId, fetch: fetchImpl }, parcel.barcode);
    result = { ok: true, message: `تمام — الشركة ردّت على آخر طرد: «${courierWords(r.status)}». قراءة بس` };
  } catch (e) {
    result = { ok: false, message: e instanceof LogestechsError ? `الشركة ردّت بخطأ (${e.status}) — راجع العنوان ورقم الشركة` : "ما قدرنا نقرا من الشركة — راجع العنوان" };
  }
  await db.courier.update({ where: { code }, data: { testOk: result.ok, testNote: result.message, testedAt: new Date() } });
  await audit({ type: "user", id: userId }, "courier.test", { type: "courier", id: code }, { after: { ok: result.ok } });
  return result;
}

/**
 * courier.check (audit fix A8, D120): every two hours from 11:00 to 21:00, each parcel the OMS shows «shipped» with no change for a day or more — of a courier
 * that has an API — is read ONCE at that courier (at most one request a second, slower after a failure, and it stops after three in a row). A disagreement
 * becomes an alert, once. Nothing is ever written to the OMS or to the courier; no name, phone or address is read.
 */
import { LogestechsError, readParcelStatus } from "@/adapters/logestechs";
import { agreesWithShipped, LOGESTECHS_STATUSES, mismatchText, QUIET_HOURS } from "@/core/couriers";
import { db } from "@/server/db";

export const MIN_GAP_MS = 1_000;
export const MAX_FAILS_IN_A_ROW = 3;
export const MAX_PARCELS = 300;
/** A parcel read in the last 20 hours is not asked again. */
const AGAIN_AFTER_H = 20;

export interface CheckDeps {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export async function runCourierCheck(now = new Date(), deps: CheckDeps = {}) {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  // a courier is asked only once the owner wrote its company number: the courier platform serves many companies, and the OMS asks it too
  const couriers = (await db.courier.findMany({ where: { hasApi: true } })).filter((c) => c.companyId);
  if (!couriers.length) return { skipped: "ما في شركة شحن إلها API ورقم شركة بالإعدادات" };
  const byCode = new Map(couriers.map((c) => [c.code, c]));
  const quiet = new Date(now.getTime() - QUIET_HOURS * 3_600_000);
  const parcels = await db.attributedOrder.findMany({
    where: { status: "shipped", isFake: false, barcode: { not: null }, courierCode: { in: [...byCode.keys()] }, shippedAt: { lte: quiet } },
    select: { omsOrderId: true, barcode: true, courierCode: true },
    orderBy: { shippedAt: "asc" },
    take: 2000,
  });
  const recent = await db.parcelCheck.findMany({ where: { checkedAt: { gt: new Date(now.getTime() - AGAIN_AFTER_H * 3_600_000) } }, select: { barcode: true } });
  const seen = new Set(recent.map((r) => r.barcode));
  const due = parcels.filter((p) => !seen.has(p.barcode!)).slice(0, MAX_PARCELS);

  let checked = 0;
  let mismatches = 0;
  let failed = 0;
  let inARow = 0;
  for (const [i, p] of due.entries()) {
    if (i) await sleep(MIN_GAP_MS * 2 ** inARow);
    const c = byCode.get(p.courierCode!)!;
    let status: string;
    try {
      status = (await readParcelStatus({ baseUrl: c.baseUrl, companyId: c.companyId, fetch: deps.fetch }, p.barcode!)).status;
    } catch (e) {
      failed++;
      // one parcel the courier does not know is not the courier being down
      if (e instanceof LogestechsError && (e.status === 404 || e.status === 400)) continue;
      if (++inARow >= MAX_FAILS_IN_A_ROW) break;
      continue;
    }
    inARow = 0;
    checked++;
    const data = { courierCode: c.code, omsOrderId: p.omsOrderId, status, checkedAt: now };
    await db.parcelCheck.upsert({ where: { barcode: p.barcode! }, create: { barcode: p.barcode!, ...data }, update: data });
    if (LOGESTECHS_STATUSES[status] && !agreesWithShipped(status)) {
      mismatches++;
      const text = mismatchText(p.barcode!, c.name, status);
      if (!(await db.alert.findFirst({ where: { kind: "courier.mismatch", text }, select: { id: true } }))) await db.alert.create({ data: { kind: "courier.mismatch", tone: "warn", text, href: "/numbers/ops" } });
    }
  }
  if (!checked && failed && inARow >= MAX_FAILS_IN_A_ROW) throw new Error("شركة الشحن ما ردّت على ولا طرد");
  return { due: due.length, checked, mismatches, failed };
}

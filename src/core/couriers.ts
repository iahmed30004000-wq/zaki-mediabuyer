/**
 * SHIPPING COMPANIES (audit fix A8, D120) — pure. What a courier's status code means beside the OMS's six, when a parcel's two answers disagree, the road of
 * the parcels per courier, and delivery and return per region. The OMS stays the truth of a shipment: a disagreement is said, never written back.
 */

export type ParcelState = "new" | "confirmed" | "shipped" | "delivered" | "returned" | "canceled" | "postponed" | "partial";

/**
 * Every code of the LogesTechs document with its Arabic name there. The document gives one name («بالمركبة») to a merged cell of three codes; they are all
 * with the courier, so all three read «shipped». «مغلقة» is a closed file (see `agrees`). «تم احضارها» is a parcel brought back in.
 */
export const LOGESTECHS_STATUSES: Record<string, { ar: string; state: ParcelState }> = {
  PENDING_CUSTOMER_CARE_APPROVAL: { ar: "طلبات جديدة", state: "new" },
  APPROVED_BY_CUSTOMER_CARE_AND_WAITING_FOR_DISPATCHER: { ar: "بانتظار تعيين سائق", state: "confirmed" },
  CANCELLED: { ar: "ملغاة", state: "canceled" },
  ASSIGNED_TO_DRIVER_AND_PENDING_APPROVAL: { ar: "بانتظار موافقة سائق", state: "confirmed" },
  REJECTED_BY_DRIVER_AND_PENDING_MANGEMENT: { ar: "رفضها السائق", state: "confirmed" },
  ACCEPTED_BY_DRIVER_AND_PENDING_PICKUP: { ar: "بانتظار التحميل", state: "confirmed" },
  MOVED_TO_SHELF_AND_OUT_OF_HANDLER_CUSTODY: { ar: "بالمركبة", state: "shipped" },
  OPENED_ISSUE_AND_WAITING_FOR_MANAGEMENT: { ar: "بالمركبة", state: "shipped" },
  SCANNED_BY_DRIVER_AND_IN_CAR: { ar: "بالمركبة", state: "shipped" },
  DELIVERED_TO_RECIPIENT: { ar: "تم التوصيل", state: "delivered" },
  POSTPONED_DELIVERY: { ar: "مؤجلة", state: "postponed" },
  RETURNED_BY_RECIPIENT: { ar: "تم ارجاعها", state: "returned" },
  COMPLETED: { ar: "مغلقة", state: "delivered" },
  TRANSFERRED_OUT: { ar: "مصدرة لشريك", state: "shipped" },
  PARTIALLY_DELIVERED: { ar: "تم توصيلها بشكل جزئي", state: "partial" },
  SWAPPED: { ar: "تم تبديلها", state: "delivered" },
  BROUGHT: { ar: "تم احضارها", state: "returned" },
  DELIVERED_TO_SENDER: { ar: "مسلمة الي المرسل", state: "returned" },
  EXPORTED_TO_THIRD_PARTY: { ar: "مصدرة الى طرف ثالث", state: "shipped" },
};

export const courierWords = (code: string): string => LOGESTECHS_STATUSES[code]?.ar ?? "حالة مش معروفة";

/**
 * The codes that say a parcel ENDED — the ones the OMS itself reads as a fact (its `logestechs.ts`); driver, shelf, partner and closing codes are the
 * courier's own handling and change nothing there. The OMS never applies these by itself either: a person confirms them, so a difference is worth saying.
 */
const ENDED = new Set(["DELIVERED_TO_RECIPIENT", "RETURNED_BY_RECIPIENT", "DELIVERED_TO_SENDER", "CANCELLED", "PARTIALLY_DELIVERED"]);

/** Does the courier's code agree with a parcel the OMS shows «shipped»? Only a code that says it ended disagrees. */
export const agreesWithShipped = (code: string): boolean => !ENDED.has(code);

export const mismatchText = (barcode: string, courier: string, code: string): string =>
  `طرد ${barcode} (${courier}): شركة الشحن بتقول «${courierWords(code)}» والـOMS لسا «مشحون» — بدها تأكيد بالـOMS`;

// ───────────── when ─────────────

/** Every two hours from 11:00 to 21:00 (Amman). */
export const CHECK_HOURS = [11, 13, 15, 17, 19, 21] as const;
export const courierSlot = (date: string, hour: number): string | null => ((CHECK_HOURS as readonly number[]).includes(hour) ? `${date}T${hour}` : null);
export const QUIET_HOURS = 24;
export const STUCK_HOURS = 48;

// ───────────── the road per courier, delivery per region ─────────────

export interface ParcelRow {
  courierCode: string | null;
  courierName: string | null;
  status: string;
  shippedAt: Date | null;
  city: string | null;
  region: string | null;
}

export interface CourierLine {
  code: string;
  name: string;
  hasApi: boolean;
  sent: number;
  shipped: number;
  delivered: number;
  returned: number;
  stuck: number;
}

const LEFT = new Set(["shipped", "delivered", "returned"]);
const wasShipped = (r: ParcelRow) => !!r.shippedAt || LEFT.has(r.status);

/** sent = handed to the courier (not cancelled); shipped = it left; stuck = still «shipped» 48 hours or more after it left. */
export function courierLines(rows: readonly ParcelRow[], couriers: readonly { code: string; name: string; hasApi: boolean }[], now: Date): CourierLine[] {
  const out = new Map<string, CourierLine>();
  for (const r of rows) {
    if (!r.courierCode || r.status === "new" || r.status === "canceled") continue;
    const c = couriers.find((x) => x.code === r.courierCode);
    const line = out.get(r.courierCode) ?? { code: r.courierCode, name: c?.name ?? r.courierName ?? r.courierCode, hasApi: !!c?.hasApi, sent: 0, shipped: 0, delivered: 0, returned: 0, stuck: 0 };
    out.set(r.courierCode, line);
    line.sent++;
    if (wasShipped(r)) line.shipped++;
    if (r.status === "delivered") line.delivered++;
    if (r.status === "returned") line.returned++;
    if (r.status === "shipped" && r.shippedAt && now.getTime() - r.shippedAt.getTime() >= STUCK_HOURS * 3_600_000) line.stuck++;
  }
  return [...out.values()].sort((a, b) => b.sent - a.sent || a.name.localeCompare(b.name, "ar"));
}

export interface VillageRow {
  id: number;
  name: string;
  arabicName: string;
  cityId: number;
  cityName: string;
  regionId: number;
  regionName: string;
}

export const UNKNOWN_REGION = "منطقة مش معروفة";
const plain = (s: string) => s.trim().replace(/[أإآ]/g, "ا").replace(/ة$/g, "ه").replace(/\s+/g, " ").toLowerCase();

/** The region of a parcel, from what the OMS sent: the region itself, else its city, else a village name that exists in one region only. */
export function regionResolver(villages: readonly VillageRow[]): (region: string | null, city: string | null) => string {
  const regions = new Map<string, string>();
  const places = new Map<string, Set<string>>();
  const put = (key: string, region: string) => places.set(key, (places.get(key) ?? new Set()).add(region));
  for (const v of villages) {
    regions.set(plain(v.regionName), v.regionName);
    regions.set(String(v.regionId), v.regionName);
    put(plain(v.cityName), v.regionName);
    put(String(v.cityId), v.regionName);
    put(plain(v.arabicName), v.regionName);
    put(plain(v.name), v.regionName);
  }
  const only = (key: string) => {
    const s = places.get(key);
    return s?.size === 1 ? [...s][0]! : null;
  };
  return (region, city) => {
    if (region?.trim()) {
      const r = regions.get(plain(region));
      if (r) return r;
    }
    if (city?.trim()) {
      const r = regions.get(plain(city)) ?? only(plain(city));
      if (r) return r;
    }
    return region?.trim() || UNKNOWN_REGION;
  };
}

export interface RegionLine {
  region: string;
  shipped: number;
  delivered: number;
  returned: number;
  /** of the parcels that ended (delivered or returned); null when none ended */
  deliveredPct: number | null;
  returnedPct: number | null;
}

export function regionLines(rows: readonly ParcelRow[], villages: readonly VillageRow[]): RegionLine[] {
  const regionOf = regionResolver(villages);
  const out = new Map<string, RegionLine>();
  for (const r of rows) {
    if (!wasShipped(r) || r.status === "canceled") continue;
    const region = regionOf(r.region, r.city);
    const line = out.get(region) ?? { region, shipped: 0, delivered: 0, returned: 0, deliveredPct: null, returnedPct: null };
    out.set(region, line);
    line.shipped++;
    if (r.status === "delivered") line.delivered++;
    if (r.status === "returned") line.returned++;
  }
  for (const l of out.values()) {
    const ended = l.delivered + l.returned;
    l.deliveredPct = ended ? Math.round((l.delivered / ended) * 100) : null;
    l.returnedPct = ended ? 100 - l.deliveredPct! : null;
  }
  return [...out.values()].sort((a, b) => b.shipped - a.shipped || a.region.localeCompare(b.region, "ar"));
}

/**
 * AUDIT FIX A8 (D120): shipping companies, read only. The adapter asks two GETs and keeps no free text; the check reads each quiet parcel once, one a second,
 * slower after a failure, says a disagreement once and writes nowhere outside the site; the OMS's new fields are kept only in their own shape.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
const s = vi.hoisted(() => ({ couriers: [] as Row[], parcels: [] as Row[], checks: [] as Row[], alerts: [] as Row[], where: null as Row | null }));

vi.mock("@/server/db", () => ({
  db: {
    courier: { findMany: async () => s.couriers.filter((c) => c.hasApi), findUnique: async ({ where }: Row) => s.couriers.find((c) => c.code === where.code) ?? null },
    attributedOrder: { findMany: async ({ where }: Row) => ((s.where = where), s.parcels) },
    parcelCheck: { findMany: async () => s.checks.filter((c) => c.recent), upsert: async ({ create }: Row) => void s.checks.push(create) },
    alert: { findFirst: async ({ where }: Row) => s.alerts.find((a) => a.text === where.text) ?? null, create: async ({ data }: Row) => void s.alerts.push(data) },
  },
}));
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));

import { readParcelStatus, readCities, LOGESTECHS_BASE } from "@/adapters/logestechs";
import { courierFields, OmsOrder } from "@/adapters/oms";
import { agreesWithShipped, courierLines, courierSlot, LOGESTECHS_STATUSES, regionLines, UNKNOWN_REGION, type ParcelRow, type VillageRow } from "@/core/couriers";
import { runCourierCheck } from "@/jobs/courier-check";
import { courierBase } from "@/server/couriers";

const NOW = new Date("2026-12-01T09:00:00Z");
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** A courier that answers each barcode as told, and remembers every call made to it. */
function courier(answers: Record<string, string | number>) {
  const calls: { url: string; method: string }[] = [];
  const waits: number[] = [];
  const headers: Record<string, string>[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET" });
    headers.push((init?.headers ?? {}) as Record<string, string>);
    const a = answers[new URL(url).searchParams.get("barcode") ?? ""];
    return typeof a === "number" ? json({}, a) : json({ status: a ?? "SCANNED_BY_DRIVER_AND_IN_CAR", cost: 1, cod: 2, id: 7, notes: "اتصل على 0599999999" });
  }) as unknown as typeof fetch;
  return { calls, waits, headers, deps: { fetch: f, sleep: async (ms: number) => void waits.push(ms) } };
}
const parcel = (barcode: string) => ({ omsOrderId: `o-${barcode}`, barcode, courierCode: "basha" });

beforeEach(() => Object.assign(s, { couriers: [{ code: "basha", name: "باشا", hasApi: true, baseUrl: null, companyId: "136" }], parcels: [], checks: [], alerts: [], where: null }));

describe("the adapter", () => {
  it("asks with GET, sends no account, and drops the free notes of an answer", async () => {
    const c = courier({});
    const r = await readParcelStatus({ fetch: c.deps.fetch }, "KSA100");
    expect(r).toEqual({ status: "SCANNED_BY_DRIVER_AND_IN_CAR", cost: 1, cod: 2, id: "7" });
    expect(c.calls).toEqual([{ url: `${LOGESTECHS_BASE}/guests/packages/status?barcode=KSA100`, method: "GET" }]);
    expect(JSON.stringify(c.calls)).not.toMatch(/email|password/i);
  });

  it("names the courier company in a header, as the OMS does — and sends none when there is no number", async () => {
    const c = courier({});
    await readParcelStatus({ fetch: c.deps.fetch, companyId: "136" }, "K1111");
    await readParcelStatus({ fetch: c.deps.fetch }, "K2222");
    expect(c.headers[0]!["company-id"]).toBe("136");
    expect(c.headers[1]).not.toHaveProperty("company-id");
  });

  it("refuses an answer that is not a status", async () => {
    await expect(readParcelStatus({ fetch: (async () => json({ status: "<html>" })) as unknown as typeof fetch }, "K1")).rejects.toThrow();
    await expect(readCities({ fetch: (async () => json({}, 500)) as unknown as typeof fetch })).rejects.toThrow("answered 500");
  });

  it("every code of the document has its Arabic name; an unknown code is never called a disagreement", () => {
    expect(Object.keys(LOGESTECHS_STATUSES)).toHaveLength(19);
    for (const v of Object.values(LOGESTECHS_STATUSES)) expect(v.ar).toMatch(/[؀-ۿ]/);
    expect(agreesWithShipped("SOMETHING_NEW")).toBe(true);
    expect(agreesWithShipped("POSTPONED_DELIVERY")).toBe(true);
    expect(agreesWithShipped("DELIVERED_TO_RECIPIENT")).toBe(false);
    expect(agreesWithShipped("PARTIALLY_DELIVERED")).toBe(false);
    // the courier's own handling is not an end: nothing to say about it
    for (const own of ["ASSIGNED_TO_DRIVER_AND_PENDING_APPROVAL", "MOVED_TO_SHELF_AND_OUT_OF_HANDLER_CUSTODY", "COMPLETED", "TRANSFERRED_OUT", "SWAPPED", "BROUGHT"]) expect(agreesWithShipped(own), own).toBe(true);
  });
});

describe("courier.check", () => {
  it("every two hours from 11 to 21, and at no other hour", () => {
    expect([10, 11, 12, 13, 21, 22, 23].map((h) => courierSlot("2026-12-01", h))).toEqual([null, "2026-12-01T11", null, "2026-12-01T13", "2026-12-01T21", null, null]);
  });

  it("asks only for parcels «shipped» a day or more, once each, a second apart; a disagreement is said once", async () => {
    s.parcels = [parcel("AAAA1"), parcel("BBBB2")];
    const c = courier({ AAAA1: "DELIVERED_TO_RECIPIENT" });
    expect(await runCourierCheck(NOW, c.deps)).toEqual({ due: 2, checked: 2, mismatches: 1, failed: 0 });
    expect(s.where).toMatchObject({ status: "shipped", shippedAt: { lte: new Date("2026-11-30T09:00:00Z") } });
    expect(c.calls).toHaveLength(2);
    expect(c.waits).toEqual([1000]);
    expect(s.alerts).toEqual([expect.objectContaining({ kind: "courier.mismatch", text: "طرد AAAA1 (باشا): شركة الشحن بتقول «تم التوصيل» والـOMS لسا «مشحون» — بدها تأكيد بالـOMS" })]);
    await runCourierCheck(NOW, courier({ AAAA1: "DELIVERED_TO_RECIPIENT" }).deps);
    expect(s.alerts).toHaveLength(1);
    expect(JSON.stringify([s.alerts, s.checks])).not.toContain("0599999999");
  });

  it("waits longer after a failure and stops after three in a row", async () => {
    s.parcels = ["A001", "A002", "A003", "A004", "A005"].map(parcel);
    const c = courier({ A001: 429, A002: 503, A003: 500 });
    await expect(runCourierCheck(NOW, c.deps)).rejects.toThrow("ما ردّت");
    expect(c.calls).toHaveLength(3);
    expect(c.waits).toEqual([2000, 4000]);
    expect(c.calls.every((x) => x.method === "GET" && x.url.startsWith(LOGESTECHS_BASE))).toBe(true);
  });

  it("a parcel the courier does not know does not stop the others; a parcel read today is not asked again", async () => {
    s.parcels = [parcel("GONE1"), parcel("DONE1"), parcel("NEXT1")];
    s.checks = [{ barcode: "DONE1", recent: true }];
    const c = courier({ GONE1: 404 });
    expect(await runCourierCheck(NOW, c.deps)).toMatchObject({ due: 2, checked: 1, failed: 1 });
  });

  it("with no courier that has an API and a company number nothing is asked", async () => {
    s.couriers = [{ code: "x", name: "x", hasApi: false, companyId: "1" }, { code: "y", name: "y", hasApi: true, companyId: null }];
    s.parcels = [parcel("ZZZZ1")];
    const c = courier({});
    expect(await runCourierCheck(NOW, c.deps)).toHaveProperty("skipped");
    expect(c.calls).toHaveLength(0);
  });
});

describe("what comes from the OMS", () => {
  it("keeps a courier, a parcel number and a place only in their own shape", () => {
    const o = { courier: { code: "basha", name: "باشا", has_api: true }, barcode: "KSA100422577363", city: "جرمانا", region: "ريف دمشق" };
    expect(courierFields(o)).toEqual({ courierCode: "basha", courierName: "باشا", courierHasApi: true, barcode: "KSA100422577363", city: "جرمانا", region: "ريف دمشق" });
    expect(courierFields({ courier: { code: "a b" }, barcode: "x;drop", city: "بيت أبو فلان 0599999999", region: "a@b.com" })).toEqual({ courierCode: null, courierName: null, courierHasApi: null, barcode: null, city: null, region: null });
  });

  it("an order without the new fields is accepted as before", () => {
    const base = { order_id: "1", product_code: "P", country: "SY", channel: "website", status: "new", created_at: "2026-11-30T08:00:00Z", order_value: "1", currency: "USD" };
    expect(OmsOrder.parse(base)).toMatchObject({ order_id: "1" });
  });
});

describe("per courier and per region", () => {
  const row = (courierCode: string, status: string, over: Partial<ParcelRow> = {}): ParcelRow => ({ courierCode, courierName: courierCode, status, shippedAt: status === "confirmed" ? null : new Date("2026-11-27T09:00:00Z"), city: null, region: "ريف دمشق", ...over });
  const villages: VillageRow[] = [{ id: 1, name: "عريقة", arabicName: "عريقة", cityId: 10, cityName: "منطقة شهبا", regionId: 3003, regionName: "السويداء" }];

  it("sent, shipped, delivered, returned and stuck; a cancelled order is not a parcel", () => {
    const lines = courierLines([row("b", "confirmed"), row("b", "shipped"), row("b", "delivered"), row("b", "returned"), row("b", "canceled")], [{ code: "b", name: "باشا", hasApi: true }], NOW);
    expect(lines).toEqual([{ code: "b", name: "باشا", hasApi: true, sent: 4, shipped: 3, delivered: 1, returned: 1, stuck: 1 }]);
  });

  it("percentages are of the parcels that ended; with none ended they are unknown, never zero", () => {
    expect(regionLines([row("b", "delivered"), row("b", "delivered"), row("b", "returned"), row("b", "shipped")], villages)[0]).toMatchObject({ shipped: 4, deliveredPct: 67, returnedPct: 33 });
    expect(regionLines([row("b", "shipped")], villages)[0]).toMatchObject({ deliveredPct: null, returnedPct: null });
  });

  it("the region is read from the villages when the OMS sent a city or a number", () => {
    const of = (region: string | null, city: string | null) => regionLines([row("b", "delivered", { region, city })], villages)[0]!.region;
    expect(of("3003", null)).toBe("السويداء");
    expect(of(null, "منطقة شهبا")).toBe("السويداء");
    expect(of(null, "عريقة")).toBe("السويداء");
    expect(of(null, null)).toBe(UNKNOWN_REGION);
  });
});

describe("the address of a courier", () => {
  it("https on the public internet only", () => {
    expect(courierBase("https://apisv2.logestechs.com/api/")).toBe("https://apisv2.logestechs.com/api");
    for (const bad of ["http://apisv2.logestechs.com", "https://localhost/api", "https://10.0.0.5/api", "https://192.168.1.2", "https://mediabuyer-db:5432", "https://u:p@host.com", "https://host.com/?a=1", "nonsense"]) expect(courierBase(bad), bad).toBeNull();
  });
});

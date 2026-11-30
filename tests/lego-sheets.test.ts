/**
 * LEGO · L18 — Google Sheets as pieces the site runs itself: «اقرا … من الشيت» and «سجّل … على الشيت» with the service account the owner linked; without the connection the piece says «ناقصها ربط» and goes to its fallback.
 */
import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { appendRows, parseRef, readRows, SheetsError } from "@/adapters/sheets";
import { dryRun, planPiece } from "@/core/piece-run";

const key = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } }).privateKey;
const calls: { url: string; method: string; body?: string }[] = [];
let sheet: unknown[][] | null = [["اسم", "تقييم", "سعر"], ["أ", "9", "3"], ["ب", "4", "8"], [], ["ج", "", "1"]];
let status = 200;
const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
  const u = String(url);
  calls.push({ url: u, method: init?.method ?? "GET", ...(init?.body ? { body: String(init.body) } : {}) });
  if (u.includes("oauth2.googleapis.com")) return new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }));
  if (status !== 200) return new Response("{}", { status });
  return new Response(JSON.stringify(u.includes(":append") ? { updates: {} } : { values: sheet }));
}) as typeof fetch;

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, linked: true }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/notify", () => ({ createNotification: async () => ({ created: true, id: "n" }) }));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: async () => ({ demo: false, totals: { current: {}, prev: {}, avg7: {} }, products: [] }) }));
vi.mock("@/adapters/drive", async (orig) => ({ ...(await orig<typeof import("@/adapters/drive")>()), driveFromEnv: () => (h.linked ? { account: { client_email: "sa@x.test", private_key: key }, fetch: fakeFetch } : null) }));

import { ADAPTERS, adapterMissing, adapterSupports } from "@/server/piece-adapters";

const SA = { account: { client_email: "sa@x.test", private_key: key }, fetch: fakeFetch };
const SID = "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms";

beforeEach(() => {
  calls.length = 0;
  status = 200;
  sheet = [["اسم", "تقييم", "سعر"], ["أ", "9", "3"], ["ب", "4", "8"], [], ["ج", "", "1"]];
  h.linked = true;
});

describe("the Sheets adapter", () => {
  it("reads a ref as the id alone or with a tab; anything else is not one", () => {
    expect(parseRef(SID)).toEqual({ id: SID, range: "" });
    expect(parseRef(`${SID}!الورقة1`)).toEqual({ id: SID, range: "الورقة1" });
    expect(parseRef("x")).toBeNull();
    expect(parseRef("a b c d e f g h i j k")).toBeNull();
  });
  it("the first row is the header; empty rows and empty cells are left out", async () => {
    const r = await readRows(SA, SID);
    expect(r.headers).toEqual(["اسم", "تقييم", "سعر"]);
    expect(r.rows).toEqual([{ اسم: "أ", تقييم: "9", سعر: "3" }, { اسم: "ب", تقييم: "4", سعر: "8" }, { اسم: "ج", سعر: "1" }]);
    expect(calls.some((c) => c.url.includes("/v4/spreadsheets/") && c.url.includes("/values/"))).toBe(true);
    expect(calls.find((c) => c.url.includes("/values/"))!.url).toContain("A1%3AL201");
  });
  it("says in words what went wrong", async () => {
    status = 403;
    await expect(readRows(SA, SID)).rejects.toThrow("الشيت مش مشارَك مع الحساب المربوط");
    status = 404;
    await expect(readRows(SA, SID)).rejects.toBeInstanceOf(SheetsError);
    await expect(readRows(SA, "x")).rejects.toThrow("معرّف الشيت مش صح");
  });
  it("adds rows at the end, typed as text (nothing evaluated)", async () => {
    expect(await appendRows(SA, `${SID}!Sheet1`, [["a", 1]])).toBe(1);
    const c = calls.find((x) => x.method === "POST" && x.url.includes(":append"))!;
    expect(c.url).toContain("valueInputOption=RAW");
    expect(c.url).toContain("insertDataOption=INSERT_ROWS");
    expect(JSON.parse(c.body!)).toEqual({ majorDimension: "ROWS", values: [["a", 1]] });
    expect(await appendRows(SA, SID, [])).toBe(0);
  });
});

const ctx = (slots: Record<string, string>, bag: object = {}) => ({ workflow: "job", workflowId: "w1", workflowName: "job", runRef: "r1", node: { id: "a", type: "step", label: "x", slots } as never, prev: null, bag, now: new Date("2026-11-30T10:00:00Z") });

describe("the pieces", () => {
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    await h.db.systemObject.create({ data: { system: "sheets", capability: "read", label: "المنتجات", ref: SID, active: true } });
    await h.db.systemObject.create({ data: { system: "sheets", capability: "rows", label: "السجل", ref: `${SID}!Sheet1`, active: true } });
  });
  it("only a sheet is the site's to read and write", () => {
    expect(adapterSupports("read", { sys: "sheets", what: "المنتجات" })).toBe(true);
    expect(adapterSupports("read", { sys: "orders", what: "x" })).toBe(false);
    expect(adapterSupports("rows", { sys: "sheets", what: "السجل" })).toBe(true);
    expect(adapterSupports("rows", { sys: "sheets" })).toBe(false);
  });
  it("read: the rows become items (numbers as numbers) and a list under the sheet's name", async () => {
    const r = await ADAPTERS.read!.run(ctx({ sys: "sheets", what: "المنتجات" }) as never);
    expect(r).toMatchObject({ ok: true, note: "قرينا 3 صف من «المنتجات»" });
    const bag = (r as { bag: { items: object[]; lists: Record<string, object[]> } }).bag;
    expect(bag.items[0]).toEqual({ اسم: "أ", تقييم: 9, سعر: 3 });
    expect(Object.keys(bag.lists).sort()).toEqual(["الشيت", "المنتجات"]);
  });
  it("read after a list is there keeps that list and stores the sheet as a list to compare against", async () => {
    const r = await ADAPTERS.read!.run(ctx({ sys: "sheets", what: "المنتجات" }, { items: [{ id: "x" }] }) as never);
    expect((r as { bag: { items: object[] } }).bag.items).toEqual([{ id: "x" }]);
  });
  it("read refuses a sheet with a customer's data in it, and a name with no link", async () => {
    sheet = [["اسم", "جوال"], ["أ", "0791234567"]];
    expect(await ADAPTERS.read!.run(ctx({ sys: "sheets", what: "المنتجات" }) as never)).toMatchObject({ ok: false, error: expect.stringContaining("بيانات زبون") });
    expect(await ADAPTERS.read!.run(ctx({ sys: "sheets", what: "مجهول" }) as never)).toMatchObject({ ok: false, error: expect.stringContaining("ما إله رابط") });
  });
  it("rows: follows the sheet's own header row; with no list it fails in words", async () => {
    const r = await ADAPTERS.rows!.run(ctx({ sys: "sheets", what: "السجل" }, { items: [{ سعر: 5, اسم: "د" }] }) as never);
    expect(r).toMatchObject({ ok: true, note: "سجّلنا 1 صف بـ«السجل»" });
    expect(JSON.parse(calls.find((c) => c.url.includes(":append"))!.body!).values).toEqual([["د", "", 5]]);
    expect(await ADAPTERS.rows!.run(ctx({ sys: "sheets", what: "السجل" }) as never)).toMatchObject({ ok: false });
  });
  it("without the connection: «ناقصها ربط» — at the plan, in «جرّبها», and if it runs anyway", async () => {
    h.linked = false;
    const prev = { ...process.env };
    delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    expect(adapterMissing("read", { sys: "sheets", what: "x" })).toBe("ناقصها ربط: Google Sheets");
    expect(adapterMissing("read", { sys: "orders" })).toBeNull();
    const node = { id: "a", type: "step", label: "x", permission: "green", piece: "read", slots: { sys: "sheets", what: "المنتجات" }, executor: "system", assignee: "site" } as never;
    const plan = planPiece(node, { adapters: adapterSupports, missing: adapterMissing, jobAssignee: "gem" });
    expect(plan).toMatchObject({ mode: "handoff", assignee: "gem", reason: "ناقصها ربط: Google Sheets" });
    expect(dryRun([node], { adapters: adapterSupports, missing: adapterMissing }, { names: {}, systems: [{ key: "sheets", name: "الشيت", active: true }], rules: [], workflowKey: "j" })[0]!.missing).toContain("ناقصها ربط: Google Sheets");
    expect(await ADAPTERS.read!.run(ctx({ sys: "sheets", what: "المنتجات" }) as never)).toMatchObject({ ok: false, error: "ناقصها ربط: Google Sheets" });
    process.env = prev;
  });
});

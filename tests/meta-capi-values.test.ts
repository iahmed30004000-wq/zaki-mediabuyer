/**
 * T6 · D150 — Meta / CAPI values are written on the «الربط» screen: the Graph API version, the dataset id, the Test Events code, and the «إرسال أحداث الشراء لميتا» switch
 * (off by default, on only from the owner's confirmed save). Saved wins, then the server value, then the default. No call to Meta: the global fetch is a trap.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ conn: new Map<string, Row>(), settings: new Map<string, Row>(), audits: [] as Row[], token: null as string | null, dataset: null as string | null, dbDown: false, capiRows: [] as Row[] }));

vi.mock("@/server/db", () => {
  const tx = {
    connectionSetting: {
      findMany: async (a?: { where?: { name?: { in?: string[] } } }) => {
        if (h.dbDown) throw new Error("down");
        const names = a?.where?.name?.in;
        return [...h.conn.values()].filter((r) => !names || names.includes(String(r.name)));
      },
      upsert: async ({ where, create, update }: { where: { name: string }; create: Row; update: Row }) => void h.conn.set(where.name, { ...(h.conn.get(where.name) ?? create), ...update }),
      deleteMany: async ({ where }: { where: { name: string } }) => void h.conn.delete(where.name),
    },
    setting: {
      findUnique: async ({ where }: { where: { key: string } }) => {
        if (h.dbDown) throw new Error("down");
        return h.settings.get(where.key) ?? null;
      },
      upsert: async ({ where, create, update }: { where: { key: string }; create: Row; update: Row }) => void h.settings.set(where.key, { ...(h.settings.get(where.key) ?? create), ...update }),
    },
    settingVersion: { create: async () => ({}) },
    user: { findUnique: async ({ where }: { where: { id: string } }) => ({ name: where.id === "u-owner" ? "أحمد" : "x" }), findMany: async () => [] },
    capiEvent: {
      findMany: async () => h.capiRows,
      update: async () => ({}),
      updateMany: async () => ({}),
      createMany: async () => ({ count: 0 }),
    },
    attributedOrder: { findMany: async () => [{ omsOrderId: "9001", capiRef: "ref1", channel: "website", currency: "USD", lpUrl: "https://lp.example.com/x" }] },
    dataset: { findFirst: async () => (h.dataset ? { metaId: h.dataset } : null) },
    $transaction: async (fn: (t: unknown) => Promise<unknown>) => fn(tx),
  };
  return { db: tx };
});
vi.mock("@/server/audit", () => ({ audit: async (actor: Row, action: string, target: Row, change: Row) => void h.audits.push({ actor, action, target, change }) }));
vi.mock("@/jobs/meta-sync", () => ({ metaToken: async () => h.token }));
vi.mock("@/server/auth", async (orig) => ({ ...(await orig<typeof import("@/server/auth")>()), requireCapability: async () => ({ id: "u-owner", role: "OWNER" }) }));
vi.mock("@/adapters/oms", async (orig) => ({ ...(await orig<typeof import("@/adapters/oms")>()), readCapiIdentifiers: async () => new Map([["ref1", { fbp: "fb.1.1.1" }]]) }));

import { capiSendOn } from "@/core/capi";
import { CAPI_OFF, checkCapiSwitch, parseSavedCapiSend, resolveCapiSend, setCurrentSavedCapiSend } from "@/core/capi-switch";
import { checkValue, fieldOf, rowOf } from "@/core/connections";
import { checkApiVersion, checkDatasetId, checkTestCode } from "@/core/meta-values";
import { enqueueCapi, sendCapi } from "@/jobs/capi";
import { clearField, reloadOverlay, saveField } from "@/server/connections";
import { refreshCapiSend, saveCapiSend } from "@/server/capi-switch";
import { testRow } from "@/server/connection-tests";
import { GET, POST } from "@/app/api/capi-send/route";

const outbound = vi.fn(async () => {
  throw new Error("OUTBOUND CALL — nothing may leave in a test");
});
const saved = { ...process.env };
const post = (body: unknown) => POST(new Request("http://x.test/api/capi-send", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));

beforeEach(() => {
  vi.stubGlobal("fetch", outbound);
  outbound.mockClear();
  h.conn.clear();
  h.settings.clear();
  h.audits.length = 0;
  h.token = null;
  h.dataset = null;
  h.dbDown = false;
  h.capiRows = [];
  setCurrentSavedCapiSend(null);
  for (const n of ["META_API_VERSION", "META_DATASET_ID", "CAPI_TEST_EVENT_CODE", "CAPI_SEND"]) delete process.env[n];
});
afterEach(async () => {
  vi.unstubAllGlobals();
  h.conn.clear();
  await reloadOverlay();
  process.env = { ...saved };
});

describe("what the owner may write", () => {
  it("version: only the list of src/core/meta-versions.ts (D159) — the details are in tests/meta-versions.test.ts", () => {
    expect(checkApiVersion("v27.0")).toEqual({ ok: true, value: "v27.0" });
    expect(checkApiVersion(" V25.0 ")).toEqual({ ok: true, value: "v25.0" });
    for (const bad of ["24.0", "v24", "v24.1", "v24.0", "v23.0", "v2.0", "v100.0", "latest", "v27.0/me", "v27.0?x=1", "../v27.0", ""]) {
      expect(checkApiVersion(bad).ok, bad).toBe(false);
    }
  });
  it("dataset: digits only", () => {
    expect(checkDatasetId("123456789012345")).toEqual({ ok: true, value: "123456789012345" });
    for (const bad of ["12", "12345678901234567890123", "abc", "123 456 789", "123456789/events", ""]) expect(checkDatasetId(bad).ok, bad).toBe(false);
  });
  it("test code: letters and digits only, 4–40", () => {
    expect(checkTestCode("TEST12345")).toEqual({ ok: true, value: "TEST12345" });
    for (const bad of ["abc", "TEST 123", "TEST-123", "TEST123&x=1", "x".repeat(41)]) expect(checkTestCode(bad).ok, bad).toBe(false);
  });
  it("are fields of the Meta card, checked by the same functions the save uses; the version is not a secret", () => {
    const row = rowOf("meta")!;
    for (const n of ["META_API_VERSION", "META_DATASET_ID", "CAPI_TEST_EVENT_CODE"]) expect(row.fields.map((f) => f.name)).toContain(n);
    expect(checkValue(fieldOf("META_API_VERSION")!, "v24.0")).toMatchObject({ ok: false });
    expect(checkValue(fieldOf("META_DATASET_ID")!, "123456789012345")).toEqual({ ok: true, value: "123456789012345" });
    // the send switch is NOT a plain field: it cannot be saved without its confirmation
    expect(fieldOf("CAPI_SEND")).toBeUndefined();
  });
});

describe("saved value, then the server's, then the default", () => {
  it("saved wins over the server value; «امسح» gives the server value back; a bad value saves nothing", async () => {
    process.env.META_API_VERSION = "v26.0";
    await expect(saveField("META_API_VERSION", "v1.0", "u-owner")).rejects.toThrow();
    expect(h.conn.size).toBe(0);
    await saveField("META_API_VERSION", "v25.0", "u-owner");
    expect(h.conn.get("META_API_VERSION")).toMatchObject({ secret: false, valuePlain: "v25.0" });
    expect(h.audits[0]).toMatchObject({ action: "connection.save", target: { id: "META_API_VERSION" } });
    expect(process.env.META_API_VERSION).toBe("v25.0");
    await clearField("META_API_VERSION", "u-owner");
    expect(process.env.META_API_VERSION).toBe("v26.0");
  });
  it("dataset and test code are read where they always were (the overlay), and the test code reaches the send", async () => {
    await saveField("META_DATASET_ID", "123456789012345", "u-owner");
    await saveField("CAPI_TEST_EVENT_CODE", "TEST12345", "u-owner");
    expect((await import("@/jobs/capi")).capiDataset).toBeTypeOf("function");
    expect(await (await import("@/jobs/capi")).capiDataset()).toBe("123456789012345");
    h.capiRows = [{ id: "r1", eventId: "e1", omsOrderId: "9001", eventName: "Purchase", channel: "website", currency: "USD", eventTime: new Date(), value: 20 }];
    const metaPost = vi.fn(async (..._a: unknown[]) => ({ events_received: 1 }));
    const send = (extra: object) => sendCapi({ meta: { post: metaPost } as never, oms: {} as never, datasetId: "123456789012345", env: { CAPI_SEND: "1" }, ...extra });
    await send({});
    expect(metaPost).toHaveBeenLastCalledWith("123456789012345/events", expect.objectContaining({ test_event_code: "TEST12345" }));
    await send({ testEventCode: null });
    expect(metaPost.mock.lastCall![1]).not.toHaveProperty("test_event_code");
    expect(outbound).not.toHaveBeenCalled();
  });
});

describe("the send switch: off by default, on only from a confirmed save", () => {
  it("nothing anywhere = off; nothing is queued or sent", async () => {
    await refreshCapiSend();
    expect(capiSendOn()).toBe(false);
    expect(await enqueueCapi(new Date())).toMatchObject({ off: true, queued: 0 });
    expect(await sendCapi({ meta: null, oms: null, datasetId: "1" })).toMatchObject({ off: true, sent: 0 });
    expect(await (await GET()).json()).toMatchObject({ on: false, source: "none", hasToken: false });
  });
  it("the old server value still counts only until the owner saves; an explicit «مطفي» beats it", async () => {
    process.env.CAPI_SEND = "1";
    await refreshCapiSend();
    expect(capiSendOn()).toBe(true);
    expect(resolveCapiSend(null, "1")).toEqual({ on: true, source: "env" });
    expect(resolveCapiSend(null, "true")).toEqual({ on: false, source: "none" });
    const r = await post({ on: false });
    expect(await r.json()).toMatchObject({ on: false, source: "app" });
    expect(capiSendOn()).toBe(false);
    expect(h.audits.find((a) => a.action === "capi.send")).toMatchObject({ change: { before: { on: true }, after: { on: false } } });
  });
  it("«شغّال» needs the confirmation, a Meta key and a dataset — each refused with a sentence, nothing saved", async () => {
    const ctx = { hasToken: true, hasDataset: true, by: "u", now: new Date("2026-12-02T10:00:00Z") };
    expect(checkCapiSwitch({ on: true }, ctx)).toMatchObject({ ok: false, error: expect.stringContaining("فهمت") });
    expect(checkCapiSwitch({ on: true, understood: "yes" }, ctx).ok).toBe(false);
    expect(checkCapiSwitch({ on: true, understood: true }, { ...ctx, hasToken: false })).toMatchObject({ ok: false, error: expect.stringContaining("مفتاح ميتا") });
    expect(checkCapiSwitch({ on: true, understood: true }, { ...ctx, hasDataset: false })).toMatchObject({ ok: false, error: expect.stringContaining("مجموعة بيانات") });
    expect(checkCapiSwitch({}, ctx).ok).toBe(false);
    const bad = await post({ on: true });
    expect(bad.status).toBe(400);
    expect(h.settings.size).toBe(0);
    expect(capiSendOn()).toBe(false);
  });
  it("confirmed with a key and a dataset: saved with who and when, audited, on at once, and «مطفي» is one press", async () => {
    h.token = "tok";
    await saveField("META_DATASET_ID", "123456789012345", "u-owner");
    const on = await (await post({ on: true, understood: true })).json();
    expect(on).toMatchObject({ on: true, source: "app", by: "أحمد", hasToken: true, hasDataset: true });
    expect(h.settings.get("capi.send")!.value).toMatchObject({ on: true, by: "u-owner" });
    expect(capiSendOn()).toBe(true);
    expect(h.audits.find((a) => a.action === "capi.send")).toMatchObject({ change: { before: { on: false }, after: { on: true } } });
    expect(await (await post({ on: false })).json()).toMatchObject({ on: false });
    expect(capiSendOn()).toBe(false);
  });
  it("a dataset the site pulled from the account counts too", async () => {
    h.token = "tok";
    h.dataset = "999999999999";
    expect(await (await post({ on: true, understood: true })).json()).toMatchObject({ on: true });
  });
  it("a row that says «on» without who and when is off; a database that does not answer is off, even with the server value at 1", async () => {
    expect(parseSavedCapiSend({ on: true, confirmedAt: null, by: null })).toEqual(CAPI_OFF);
    expect(parseSavedCapiSend({ on: true, confirmedAt: "x", by: "u" })).toEqual(CAPI_OFF);
    expect(parseSavedCapiSend(null)).toBeNull();
    h.settings.set("capi.send", { value: { on: true } });
    await refreshCapiSend();
    expect(capiSendOn()).toBe(false);
    process.env.CAPI_SEND = "1";
    h.dbDown = true;
    await refreshCapiSend();
    expect(capiSendOn()).toBe(false);
  });
  it("a caller that passes its own env is asked about that env alone (tests and scripts)", () => {
    expect(capiSendOn({ CAPI_SEND: "1" })).toBe(true);
    expect(capiSendOn({})).toBe(false);
  });
});

describe("«اختبر الربط» of the Meta card", () => {
  it("one read-only call (the account's name, with the saved version), plus a sentence about what is saved — no send, no webhook", async () => {
    process.env.META_SYSTEM_USER_TOKEN = "tok-123456789";
    await saveField("META_API_VERSION", "v25.0", "u-owner");
    const calls: { url: string; method: string }[] = [];
    const fetchImpl = (async (u: unknown, init?: RequestInit) => (calls.push({ url: String(u), method: init?.method ?? "GET" }), new Response(JSON.stringify({ id: "1", name: "حساب" })))) as unknown as typeof fetch;
    const r = await testRow("meta", "u-owner", fetchImpl);
    expect(r.ok).toBe(true);
    expect(r.message).toContain("v25.0");
    expect(r.message).toContain("إرسال الشراء: مطفي");
    expect(calls).toEqual([{ url: "https://graph.facebook.com/v25.0/me?fields=id,name", method: "GET" }]);
    expect(outbound).not.toHaveBeenCalled();
    // an accepted version: nothing about a fallback
    expect(r.message).not.toContain("والموقع بيستعمل");
  });
  it("a configured version outside the accepted list: the test still names it (it is what is configured), and says the site uses v27.0 instead (D192)", async () => {
    process.env.META_SYSTEM_USER_TOKEN = "tok-123456789";
    process.env.META_API_VERSION = "v24.0"; // as a server setting from before D159 (a save would refuse it)
    const fetchImpl = (async () => new Response(JSON.stringify({ id: "1", name: "حساب" }))) as unknown as typeof fetch;
    const r = await testRow("meta", "u-owner", fetchImpl).finally(() => delete process.env.META_API_VERSION);
    expect(r.message).toContain("بإصدار v24.0");
    expect(r.message).toContain("والموقع بيستعمل v27.0 بداله بالمزامنة");
  });
});

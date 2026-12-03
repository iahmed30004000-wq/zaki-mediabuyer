/**
 * LEGO · L23 — a web address and n8n as pieces the site runs itself: only addresses and webhooks the owner listed, https, no redirect, no private address, signed for n8n, nothing with a customer's data kept or sent, once per piece.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signBody, siteConfigFrom } from "@/core/step-exec";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/notify", () => ({ createNotification: async () => ({ created: true, id: "n" }) }));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: async () => ({ demo: false, totals: { current: {}, prev: {}, avg7: {} }, products: [] }) }));

import { ADAPTERS, adapterMissing, adapterSupports } from "@/server/piece-adapters";

const saved = { ...process.env };
const NOW = new Date("2026-11-30T10:00:00Z");
const calls: { url: string; method: string; headers: Record<string, string>; body?: string }[] = [];
let answer: () => Response = () => new Response("[]");
const fetchImpl = (async (u: string | URL, init?: RequestInit) => {
  calls.push({ url: String(u), method: init?.method ?? "GET", headers: (init?.headers ?? {}) as Record<string, string>, ...(init?.body ? { body: String(init.body) } : {}) });
  return answer();
}) as typeof fetch;
let addrs = ["93.184.216.34"];
const ctx = (slots: Record<string, string>, bag: object = {}) => ({
  workflow: "job", workflowId: "w1", workflowName: "job", runRef: "r1", node: { id: "a", type: "step", label: "نفّذ", slots } as never, prev: null, bag, now: NOW,
  deps: { fetch: fetchImpl, resolve: async () => addrs, cfg: siteConfigFrom(process.env) },
});

beforeEach(async () => {
  calls.length = 0;
  addrs = ["93.184.216.34"];
  answer = () => new Response("[]");
  process.env.STEP_HTTP_ALLOW = "api.example.com";
  process.env.N8N_BASE_URL = "https://n8n.example.com";
  process.env.N8N_WEBHOOK_SECRET = "test-secret-value";
  process.env.N8N_ALLOWED_PATHS = "daily-ops";
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  await h.db.systemObject.create({ data: { system: "web", capability: "read", label: "الأسعار", ref: "https://api.example.com/prices", active: true } });
  await h.db.systemObject.create({ data: { system: "n8n", capability: "act", label: "جولة", ref: "daily-ops", active: true } });
});
afterEach(() => {
  process.env = { ...saved };
});

describe("a web address", () => {
  it("only an address of the owner's list, read by one GET", async () => {
    expect(adapterSupports("read", { sys: "web", what: "الأسعار" })).toBe(true);
    answer = () => new Response(JSON.stringify([{ name: "أ", price: 3 }, { name: "ب", price: 5 }]));
    const r = await ADAPTERS.read!.run(ctx({ sys: "web", what: "الأسعار" }) as never);
    expect(r).toMatchObject({ ok: true, note: "قرينا 2 عنصر من «الأسعار»" });
    expect((r as { bag: { items: object[] } }).bag.items).toEqual([{ name: "أ", price: 3 }, { name: "ب", price: 5 }]);
    expect(calls[0]).toMatchObject({ url: "https://api.example.com/prices", method: "GET" });
  });
  it("text becomes the text for the pieces that send words; an object is one item", async () => {
    answer = () => new Response("ملخص اليوم: كل شي تمام");
    expect(await ADAPTERS.read!.run(ctx({ sys: "web", what: "الأسعار" }) as never)).toMatchObject({ ok: true, bag: { text: "ملخص اليوم: كل شي تمام" } });
    answer = () => new Response(JSON.stringify({ total: 5 }));
    expect(((await ADAPTERS.read!.run(ctx({ sys: "web", what: "الأسعار" }) as never)) as { bag: { items: object[] } }).bag.items).toEqual([{ total: 5 }]);
  });
  it("refused: a customer's data in the answer, a redirect, a private address, a host not on the list, no address for the name", async () => {
    answer = () => new Response("اتصل 0791234567");
    expect(await ADAPTERS.read!.run(ctx({ sys: "web", what: "الأسعار" }) as never)).toMatchObject({ ok: false, error: expect.stringContaining("بيانات زبون") });
    answer = () => new Response("", { status: 302 });
    expect(await ADAPTERS.read!.run(ctx({ sys: "web", what: "الأسعار" }) as never)).toMatchObject({ ok: false, error: expect.stringContaining("تحويل") });
    answer = () => new Response("[]");
    addrs = ["10.0.0.5"];
    expect(await ADAPTERS.read!.run(ctx({ sys: "web", what: "الأسعار" }) as never)).toMatchObject({ ok: false, error: expect.stringContaining("داخلي") });
    addrs = ["93.184.216.34"];
    await h.db.systemObject.create({ data: { system: "web", capability: "read", label: "برّا", ref: "https://evil.example.org/x", active: true } });
    expect(await ADAPTERS.read!.run(ctx({ sys: "web", what: "برّا" }) as never)).toMatchObject({ ok: false, error: expect.stringContaining("مش بقائمتك المسموحة") });
    expect(await ADAPTERS.read!.run(ctx({ sys: "web", what: "مجهول" }) as never)).toMatchObject({ ok: false, error: expect.stringContaining("ما إله عنوان") });
  });
  it("a server error is worth trying again; a missing list means «ناقصها ربط»", async () => {
    answer = () => new Response("x", { status: 503 });
    expect(await ADAPTERS.read!.run(ctx({ sys: "web", what: "الأسعار" }) as never)).toMatchObject({ ok: false, retryable: true });
    delete process.env.STEP_HTTP_ALLOW;
    expect(adapterMissing("read", { sys: "web", what: "x" })).toBe("ناقص مفتاح: قائمة المواقع المسموحة — حطّه من الربط ← الويب — المواقع المسموحة");
  });
});

describe("n8n", () => {
  const bag = { text: "نص", items: [{ id: "a" }] };
  it("a signed call to the webhook the owner listed, with the text and the items — once", async () => {
    expect(adapterSupports("act", { sys: "n8n", what: "جولة" })).toBe(true);
    expect(adapterSupports("act", { sys: "orders", what: "x" })).toBe(false);
    answer = () => new Response("ok", { status: 200 });
    const r = await ADAPTERS.act!.run(ctx({ sys: "n8n", what: "جولة" }, bag) as never);
    expect(r).toMatchObject({ ok: true, bag: { sent: ["a"] } });
    const c = calls[0]!;
    expect(c).toMatchObject({ url: "https://n8n.example.com/webhook/daily-ops", method: "POST" });
    expect(JSON.parse(c.body!)).toMatchObject({ workflow: "job", run_ref: "r1", text: "نص", items: [{ id: "a" }] });
    const ts = c.headers["x-mb-timestamp"]!;
    expect(c.headers["x-mb-signature"]).toBe(signBody("test-secret-value", ts, c.body!));
    expect(await ADAPTERS.act!.run(ctx({ sys: "n8n", what: "جولة" }, { ...bag, sent: ["a"] }) as never)).toMatchObject({ ok: true, note: "النداء انبعت قبل" });
    expect(calls).toHaveLength(1);
  });
  it("refused: a webhook not on the list, customer data in what would be sent, no webhook for the name; no link means «ناقصها ربط»", async () => {
    await h.db.systemObject.create({ data: { system: "n8n", capability: "act", label: "غريب", ref: "other-hook", active: true } });
    expect(await ADAPTERS.act!.run(ctx({ sys: "n8n", what: "غريب" }, bag) as never)).toMatchObject({ ok: false, error: expect.stringContaining("مش بقائمتك المسموحة") });
    expect(await ADAPTERS.act!.run(ctx({ sys: "n8n", what: "جولة" }, { text: "اتصل 0791234567" }) as never)).toMatchObject({ ok: false });
    expect(await ADAPTERS.act!.run(ctx({ sys: "n8n", what: "مجهول" }, bag) as never)).toMatchObject({ ok: false, error: expect.stringContaining("ما إله webhook") });
    expect(calls).toHaveLength(0);
    delete process.env.N8N_BASE_URL;
    expect(adapterMissing("act", { sys: "n8n", what: "x" })).toBe("ناقص مفتاح: كلمة توقيع n8n — حطّه من الربط ← n8n (تنفيذ الخطوات)");
    expect(await ADAPTERS.act!.run(ctx({ sys: "n8n", what: "جولة" }, bag) as never)).toMatchObject({ ok: false, error: "ناقص مفتاح: كلمة توقيع n8n — حطّه من الربط ← n8n (تنفيذ الخطوات)" });
  });
  it("a refusal from n8n is told by its status; a server error is worth trying again", async () => {
    answer = () => new Response("no", { status: 500 });
    expect(await ADAPTERS.act!.run(ctx({ sys: "n8n", what: "جولة" }, bag) as never)).toMatchObject({ ok: false, error: "ردّ 500", retryable: true });
    answer = () => new Response("no", { status: 400 });
    expect(await ADAPTERS.act!.run(ctx({ sys: "n8n", what: "جولة" }, bag) as never)).toMatchObject({ ok: false, retryable: false });
  });
});

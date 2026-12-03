/**
 * LEGO · L19 — Google Drive as pieces the site runs itself («راقب مجلد» · «احفظ على Drive») and as a trigger («لما وصل ملف جديد»): names and kinds only, never a file's content; a new file is one event.
 */
import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTextFile, listNewFiles } from "@/adapters/drive";
import { jobRow } from "./helpers/fake-db";

const key = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } }).privateKey;
const calls: { url: string; method: string; body?: string }[] = [];
let files: { id: string; name: string; mimeType: string; createdTime: string }[] = [];
let upstatus = 200;
const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
  const u = String(url);
  calls.push({ url: u, method: init?.method ?? "GET", ...(init?.body ? { body: String(init.body) } : {}) });
  if (u.includes("oauth2.googleapis.com")) return new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }));
  if (u.includes("/upload/drive/v3/files")) return new Response(JSON.stringify({ id: "new1" }), { status: upstatus });
  return new Response(JSON.stringify({ files }));
}) as typeof fetch;

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, linked: true }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/notify", () => ({ createNotification: async () => ({ created: true, id: "n" }), dispatchNotification: async () => ({ delivered: false }) }));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: async () => ({ demo: false, totals: { current: {}, prev: {}, avg7: {} }, products: [] }) }));
vi.mock("@/adapters/drive", async (orig) => ({ ...(await orig<typeof import("@/adapters/drive")>()), driveFromEnv: () => (h.linked ? { account: { client_email: "sa@x.test", private_key: key }, fetch: fakeFetch } : null) }));

import { ADAPTERS, adapterMissing, adapterSupports, toCsv } from "@/server/piece-adapters";
import { pollFiles } from "@/server/triggers";

const SA = { account: { client_email: "sa@x.test", private_key: key }, fetch: fakeFetch };
const dec = (u: string) => decodeURIComponent(u.replace(/\+/g, " "));
const NOW = new Date("2026-11-30T10:00:00Z");
const ctx = (slots: Record<string, string>, bag: object = {}) => ({ workflow: "job", workflowId: "w1", workflowName: "مهمة", runRef: "r1", node: { id: "a", type: "step", label: "x", slots } as never, prev: null, bag, now: NOW });

beforeEach(async () => {
  calls.length = 0;
  upstatus = 200;
  h.linked = true;
  files = [{ id: "f1", name: "فاتورة 12.pdf", mimeType: "application/pdf", createdTime: "2026-11-30T09:50:00Z" }];
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  await h.db.systemObject.create({ data: { system: "drive", capability: "watch", label: "الفواتير", ref: "FOLDER1", active: true } });
  await h.db.systemObject.create({ data: { system: "drive", capability: "save", label: "التقارير", ref: "FOLDER2", active: true } });
});

describe("the Drive adapter", () => {
  it("lists the files created after a moment (never the content), and uploads a text file with one multipart call", async () => {
    const got = await listNewFiles(SA, "FOLDER1", new Date("2026-11-30T09:00:00Z"));
    expect(got).toHaveLength(1);
    const url = dec(calls.find((c) => c.url.includes("/drive/v3/files"))!.url);
    expect(url).toContain("createdTime > '2026-11-30T09:00:00.000Z'");
    expect(url).toContain("'FOLDER1' in parents");
    expect(url).toContain("trashed = false");
    expect(url).not.toContain("alt=media");
    expect(await createTextFile(SA, "FOLDER2", "تقرير.csv", "a,b")).toBe("new1");
    const up = calls.find((c) => c.method === "POST" && c.url.includes("/upload/"))!;
    expect(up.url).toContain("uploadType=multipart");
    expect(up.body).toContain('"parents":["FOLDER2"]');
    upstatus = 403;
    await expect(createTextFile(SA, "FOLDER2", "x", "y")).rejects.toThrow("403");
  });
  it("a list is a CSV where a cell that looks like a formula is plain text", () => {
    expect(toCsv([{ a: "x", b: '=HYPERLINK("e")' }, { a: 'يقول "مرحبا"', b: 2 }])).toBe(`"a","b"\n"x","'=HYPERLINK(""e"")"\n"يقول ""مرحبا""","2"`);
  });
});

describe("the pieces", () => {
  it("only a Drive folder is the site's to watch and save to", () => {
    expect(adapterSupports("watch", { sys: "drive", what: "الفواتير" })).toBe(true);
    expect(adapterSupports("watch", { sys: "telegram", what: "x" })).toBe(false);
    expect(adapterSupports("save", { sys: "drive", what: "التقارير" })).toBe(true);
  });
  it("watch: new files since the last good run become items; a name with customer data is left out", async () => {
    files.push({ id: "f2", name: "اتصل 0791234567.pdf", mimeType: "application/pdf", createdTime: "2026-11-30T09:55:00Z" });
    const r = await ADAPTERS.watch!.run(ctx({ sys: "drive", what: "الفواتير" }) as never);
    expect(r).toMatchObject({ ok: true, note: expect.stringContaining("1 ملف جديد") });
    expect((r as { bag: { items: object[] } }).bag.items).toEqual([{ id: "f1", name: "فاتورة 12.pdf", kind: "pdf", at: "2026-11-30T09:50:00Z" }]);
    expect((r as { note: string }).note).toContain("انتركوا");
    // since: no good run before → the last day
    expect(dec(calls.find((c) => c.url.includes("/drive/v3/files"))!.url)).toContain("createdTime > '2026-11-29T10:00:00.000Z'");
  });
  it("watch looks from the start of the last good run of this task", async () => {
    await h.db.workflowRun.create({ data: { workflowId: "w1", ref: "old", status: "ok", startedAt: new Date("2026-11-30T08:00:00Z"), nodeStates: {} } });
    await ADAPTERS.watch!.run(ctx({ sys: "drive", what: "الفواتير" }) as never);
    expect(dec(calls.find((c) => c.url.includes("/drive/v3/files"))!.url)).toContain("createdTime > '2026-11-30T08:00:00.000Z'");
  });
  it("save: a CSV file in the folder; with no list, or a customer's data, or no link, it fails in words", async () => {
    const r = await ADAPTERS.save!.run(ctx({ sys: "drive", what: "التقارير" }, { items: [{ a: 1 }] }) as never);
    expect(r).toMatchObject({ ok: true, note: "حفظنا 1 عنصر بملف بمجلد «التقارير»" });
    expect(calls.find((c) => c.url.includes("/upload/"))!.body).toContain("مهمة 2026-11-30.csv");
    expect(await ADAPTERS.save!.run(ctx({ sys: "drive", what: "التقارير" }) as never)).toMatchObject({ ok: false });
    expect(await ADAPTERS.save!.run(ctx({ sys: "drive", what: "التقارير" }, { items: [{ phone: "0791234567" }] }) as never)).toMatchObject({ ok: false });
    expect(await ADAPTERS.save!.run(ctx({ sys: "drive", what: "غير موجود" }, { items: [{ a: 1 }] }) as never)).toMatchObject({ ok: false, error: expect.stringContaining("ما إله رابط") });
    h.linked = false;
    expect(await ADAPTERS.save!.run(ctx({ sys: "drive", what: "التقارير" }, { items: [{ a: 1 }] }) as never)).toMatchObject({ ok: false, error: "ناقص مفتاح: ملف حساب جوجل — حطّه من الربط ← جوجل درايف (Service Account)" });
    const prev = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    expect(adapterMissing("watch", { sys: "drive", what: "x" })).toBe("ناقص مفتاح: ملف حساب جوجل — حطّه من الربط ← جوجل درايف (Service Account)");
    if (prev) process.env.GOOGLE_SERVICE_ACCOUNT_JSON = prev;
  });
});

describe("«لما وصل ملف جديد»", () => {
  const job = () => h.db.workflow.create({ data: { ...jobRow("invoices", ["a"]), graph: { nodes: [{ id: "start", type: "trigger", label: "لما", slots: { on: "file_new", detail: "الفواتير" } }, { id: "a", type: "step", label: "x", permission: "green" }], edges: [{ from: "start", to: "a" }] }, kind: "manual", executor: "claude_mcp", assigneeKey: "claude", number: 1 } });
  it("starts the job for each new file in its folder, once per file", async () => {
    await job();
    expect(await pollFiles(NOW)).toBe(1);
    expect((h.db.handoff as unknown as { rows: { runRef: string }[] }).rows[0]!.runRef).toBe("event:file_new:f1");
    expect(await pollFiles(NOW)).toBe(0);
    expect(dec(calls.filter((c) => c.url.includes("/drive/v3/files")).at(-1)!.url)).toContain("createdTime > '2026-11-30T09:25:00.000Z'");
  });
  it("reads nothing when the link is not made or the folder has no link of its own", async () => {
    await job();
    h.linked = false;
    expect(await pollFiles(NOW)).toBe(0);
    h.linked = true;
    await h.db.systemObject.deleteMany({ where: { system: "drive", capability: "watch" } });
    expect(await pollFiles(NOW)).toBe(0);
  });
});

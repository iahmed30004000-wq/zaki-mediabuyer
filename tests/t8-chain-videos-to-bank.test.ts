/**
 * T8 · #48 videos-to-bank as a chain of pieces: the pure shape (ids kept, valid drawing), the plan (who does each step, where it stops and with which sentence), and «جرّب» on mocked clients — the step report, zero outbound
 * writes (a GET-only trap on the orders door, nothing written to the database).
 */
import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { JOB_CHAINS, chainOf } from "@/core/job-chains/index";
import { chainGraph, chainState } from "@/core/job-chains";
import { GraphSchema } from "@/core/workflow";
import { chainJob, expectNothingWritten, NOW, omsFetch, order, planOf, withPlaceholders } from "./helpers/chain-try";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", async () => ({ appOrigin: () => "https://x.test", omsLinked: () => true, omsBaseUrl: () => process.env.OMS_BASE_URL ?? null, omsToken: () => process.env.OMS_TOKEN ?? null }));
vi.mock("@/server/page-numbers", () => ({ loadPageSpend: async () => null }));
const d = vi.hoisted(() => ({ linked: false, files: [] as { id: string; name: string; mimeType: string; createdTime: string }[], calls: [] as { url: string; method: string }[] }));
const key = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } }).privateKey;
const driveFetch = (async (url: string | URL, init?: RequestInit) => {
  d.calls.push({ url: String(url), method: init?.method ?? "GET" });
  if (String(url).includes("oauth2.googleapis.com")) return new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }));
  return new Response(JSON.stringify({ files: d.files }));
}) as typeof fetch;
vi.mock("@/adapters/drive", async (orig) => ({ ...(await orig<typeof import("@/adapters/drive")>()), driveFromEnv: () => (d.linked ? { account: { client_email: "sa@x.test", private_key: key }, fetch: driveFetch } : null) }));

import { tryJob } from "@/server/try-run";

type Rows = Record<string, any>[];
const rows = (name: string): Rows => (h.db as unknown as Record<string, { rows: Rows }>)[name]!.rows;
const real = chainOf("videos-to-bank")!;
const IDS = ["s1", "s2", "s3", "s4", "s5"];
const { chain, graph: before } = withPlaceholders(real, IDS);
let seen: { url: string; method: string }[];

beforeEach(async () => {
  d.linked = false;
  delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  d.calls.length = 0;
  d.files = [];
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  seen = [];
  await h.db.actor.create({ data: { key: "claude", name: "Claude الرئيسي", kind: "agent", thinks: true } });
  process.env.OMS_BASE_URL = "https://oms.test";
  process.env.OMS_TOKEN = "t-not-real";
});

const tryIt = async (orders: unknown[] = []) =>
  tryJob("videos-to-bank", { type: "user", id: "u1" }, { exec: { cfg: { allow: [], n8nSecret: null, n8nBase: null } as never, now: () => NOW, resolve: async () => ["93.184.216.34"], fetch: omsFetch(orders, seen) }, adapters: (await import("@/server/piece-adapters")).ADAPTERS as never });

describe("the chain (pure)", () => {
  it("is registered once with its real hash, keeps every old step id and the job's trigger, and is a valid drawing", () => {
    expect(JOB_CHAINS.filter((c) => c.key === "videos-to-bank")).toHaveLength(1);
    expect(real.fromHash).toMatch(/^[0-9a-f]{64}$/);
    expect(chainState(chain, before as never)).toBe("convert");
    const g = chainGraph(chain, before as never)!;
    expect(GraphSchema.safeParse(g).success).toBe(true);
    const ids = g.nodes.map((n) => n.id);
    for (const old of IDS.filter((i) => !["s5"].includes(i))) expect(ids).toContain(old);
    expect(g.nodes[0]).toEqual(before.nodes[0]);
    expect(g.nodes.filter((n) => n.piece).map((n) => n.piece)).toEqual(["watch", "dedupe", "see", "act", "notify"]);
    expect(chainState(chain, g)).toBe("already");
  });
  it("what nobody defined is written down, and no figure is in the public chain", () => {
    expect(real.undefined ?? []).toHaveLength(2);
    expect(JSON.stringify(real.steps)).not.toMatch(/\d{2,}/);
  });
});

describe("the plan: who does each step and where it stops", () => {
  it("matches the design", async () => {
    const plan = await planOf(chain, before);
    expect(plan.map((p) => [p.node.id, p.mode, (p as any).assignee ?? null])).toEqual([["s1", "handoff", "owner"],["s2", "site", null],["s2b", "handoff", "claude"],["s3", "handoff", "claude"],["s4", "site", null]]);
    expect((plan.find((p) => p.node.id === "s1") as any).reason).toBe("ناقص مفتاح: ملف حساب جوجل — حطّه من الربط ← جوجل درايف (Service Account)");
  });
});

describe("«جرّب»: nothing is written, sent or called", () => {
  it("the step report, no write, GET-only", async () => {
    await chainJob(h.db, chain, before);
    const r = await tryIt([]);
    expect(r.steps.map((x) => [x.id, x.kind])).toEqual([["s1", "missing"],["s2", "failed"],["s2b", "queue"],["s3", "after"],["s4", "after"]]);

    for (const x of seen) expect(x).toMatchObject({ method: "GET" });
    expectNothingWritten(rows);
  });

  it("without the Drive key: the exact sentence, and no call", async () => {
    await chainJob(h.db, chain, before);
    const r = await tryIt();
    expect(r.steps[0]).toMatchObject({ id: "s1", kind: "missing", note: "ناقص مفتاح: ملف حساب جوجل — حطّه من الربط ← جوجل درايف (Service Account)" });
    expect(r.ok).toBe(false);
    expect(d.calls).toEqual([]);
  });

  it("with the key but no folder link: «ناقص: رابط المجلد …» — the owner adds the folder among the Drive objects", async () => {
    d.linked = true;
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = "{}";
    await chainJob(h.db, chain, before);
    const r = await tryIt();
    expect(r.steps[0]).toMatchObject({ id: "s1", kind: "missing" });
    expect(r.steps[0]!.note).toBe("ناقص: رابط المجلد «مجلدات الفيديوهات الجديدة» — ضيفه بأغراض النظام «Google Drive»");
  });

  it("with the key and the folder: reads the new files (names and kinds only), (a file named with a phone is left out), hands the looking and the registering to Claude — and writes nothing", async () => {
    d.linked = true;
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = "{}";
    d.files = [{ id: "f1", name: "فيديو جديد.mp4", mimeType: "video/mp4", createdTime: "2026-12-03T10:00:00Z" }, { id: "f2", name: "مكالمة 0791234567.mp4", mimeType: "video/mp4", createdTime: "2026-12-03T10:05:00Z" }];
    await h.db.systemObject.create({ data: { system: "drive", capability: "watch", label: "مجلدات الفيديوهات الجديدة", ref: "FOLDER1", active: true } });
    await chainJob(h.db, chain, before);
    const r = await tryIt();
    expect(r.steps.map((x) => [x.id, x.kind])).toEqual([["s1", "read"], ["s2", "read"], ["s2b", "queue"], ["s3", "after"], ["s4", "after"]]);
    expect(r.steps[0]!.note).toContain("1 ملف جديد");
    expect(r.steps[0]!.note).toContain("اسمه فيه بيانات زبون");
    // the list of earlier runs is empty, so nothing is dropped yet; the Drive calls are the token and ONE list read — nothing uploaded or renamed
    expect(d.calls.filter((c) => !c.url.includes("oauth2.googleapis.com")).every((c) => c.method === "GET")).toBe(true);
    expectNothingWritten(rows);
    expect(JSON.stringify(r)).not.toContain("0791234567");
  });
});

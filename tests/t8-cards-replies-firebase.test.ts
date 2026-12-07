/**
 * T8 · item 3 — the «نظام الردود» (Chatwoot) card and the «إشعارات الجوال» (Firebase) card, end to end on a throwaway in-memory store: what is saved where, that a secret is sealed and
 * never comes back, that the screen's value beats the environment's (and the environment is the fallback), and that «اختبر الربط» only READS (a trap fails any POST). No real key, no network.
 * The key pair is made at run time — nothing secret is written in this file.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { exportPKCS8, generateKeyPair } from "jose";
import { resetFcmTokenCache } from "@/adapters/fcm";

type Row = { name: string; secret: boolean; valuePlain: string | null; valueEnc: string | null; last4: string | null; updatedBy: string | null; updatedAt: Date };
const s = vi.hoisted(() => ({ rows: new Map<string, Row>(), audits: [] as { action: string; after?: unknown }[] }));

vi.mock("@/server/db", () => ({
  db: {
    user: { findMany: async () => [] },
    connectionSetting: {
      findMany: async (q?: { where?: { name?: { in: string[] } } }) => [...s.rows.values()].filter((r) => !q?.where?.name || q.where.name.in.includes(r.name)),
      upsert: async ({ where, create }: { where: { name: string }; create: Omit<Row, "name" | "updatedAt"> & { name: string } }) => void s.rows.set(where.name, { ...create, updatedAt: new Date() }),
      deleteMany: async ({ where }: { where: { name: string | { in: string[] } } }) => {
        for (const n of typeof where.name === "string" ? [where.name] : where.name.in) s.rows.delete(n);
      },
    },
  },
}));
vi.mock("@/server/settings", () => ({ setSetting: async () => undefined }));
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, action: string, _t: unknown, d?: { after?: unknown }) => void s.audits.push({ action, after: d?.after }) }));
vi.mock("@/server/auth", () => ({
  HttpError: class extends Error {
    constructor(public status: number, m: string) {
      super(m);
    }
  },
}));
vi.mock("@/server/secrets", () => ({
  MASTER_KEY_MISSING: "no key",
  masterKeyConfigured: () => true,
  sealSecret: (_n: string, v: string) => `sealed:${Buffer.from(v).toString("base64")}`,
  openSecret: (_n: string, v: string | null) => (v?.startsWith("sealed:") ? Buffer.from(v.slice(7), "base64").toString() : null),
}));
vi.mock("@/server/connection-status", () => ({ connectionStatuses: async () => ({}) }));
vi.mock("@/server/oms-beat", () => ({ loadOmsBeat: async () => undefined }));
vi.mock("@/server/write-mode", () => ({ refreshWriteMode: async () => undefined }));
vi.mock("@/server/capi-switch", () => ({ refreshCapiSend: async () => undefined }));

import { clearField, connectionsView, reloadOverlay, saveField } from "@/server/connections";
import { testRow } from "@/server/connection-tests";
import { rowOf } from "@/core/connections";

const NAMES = ["REPLIES_BASE_URL", "REPLIES_ACCOUNT_ID", "REPLIES_TOKEN", "FIREBASE_API_KEY", "FIREBASE_PROJECT_ID", "FIREBASE_MESSAGING_SENDER_ID", "FIREBASE_APP_ID", "FIREBASE_VAPID_KEY", "FIREBASE_SERVICE_ACCOUNT_JSON"];
const REPLIES_TOKEN = "chatwoot-token-AAAA1111BBBB2222";
let account = "";
beforeAll(async () => {
  const pair = await generateKeyPair("RS256", { extractable: true });
  account = JSON.stringify({ type: "service_account", client_email: "svc@my-project.iam.gserviceaccount.com", private_key: await exportPKCS8(pair.privateKey), project_id: "my-project" });
});

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
}
/** the trap: every call is recorded; anything but a GET to Chatwoot (or the token mint to Google) is a failure of the test itself */
function trap(answer: (url: string) => Response) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), method: (init?.method ?? "GET").toUpperCase(), headers: (init?.headers ?? {}) as Record<string, string> });
    return answer(String(url));
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

beforeEach(async () => {
  s.rows.clear();
  s.audits.length = 0;
  for (const n of NAMES) delete process.env[n];
  resetFcmTokenCache();
  await reloadOverlay();
});
afterEach(() => vi.restoreAllMocks());

describe("the cards exist, with the fields the code really reads", () => {
  it("replies: address, account number, user token (sealed) — exactly what repliesFromEnv reads", () => {
    const r = rowOf("replies")!;
    expect(r.title).toBe("نظام الردود");
    expect(r.testable).toBe(true);
    expect(r.fields.map((f) => [f.name, f.kind])).toEqual([["REPLIES_BASE_URL", "url"], ["REPLIES_ACCOUNT_ID", "text"], ["REPLIES_TOKEN", "secret"]]);
  });
  it("firebase: the five web values plain, the service-account file sealed — exactly what firebaseMissing asks for", () => {
    const r = rowOf("firebase")!;
    expect(r.testable).toBe(true);
    expect(r.fields.map((f) => f.name)).toEqual(["FIREBASE_API_KEY", "FIREBASE_PROJECT_ID", "FIREBASE_MESSAGING_SENDER_ID", "FIREBASE_APP_ID", "FIREBASE_VAPID_KEY", "FIREBASE_SERVICE_ACCOUNT_JSON", "FIREBASE_ANDROID_APP_ID"]);
    expect(r.fields.find((f) => f.name === "FIREBASE_SERVICE_ACCOUNT_JSON")!.kind).toBe("file");
  });
});

describe("saved in the database, secrets sealed and never echoed", () => {
  it("replies: the address and account are plain; the token is sealed; the view shows only the last four", async () => {
    await saveField("REPLIES_BASE_URL", "https://chat.zakiai.io/", "u1");
    await saveField("REPLIES_ACCOUNT_ID", "2", "u1");
    await saveField("REPLIES_TOKEN", REPLIES_TOKEN, "u1");
    expect(s.rows.get("REPLIES_BASE_URL")).toMatchObject({ secret: false, valuePlain: "https://chat.zakiai.io", valueEnc: null });
    expect(s.rows.get("REPLIES_TOKEN")).toMatchObject({ secret: true, valuePlain: null, last4: "2222" });
    expect(s.rows.get("REPLIES_TOKEN")!.valueEnc).not.toContain(REPLIES_TOKEN);
    const view = await connectionsView();
    const row = view.rows.find((x) => x.key === "replies")!;
    const tok = row.fields.find((f) => f.name === "REPLIES_TOKEN")!;
    expect(tok.source).toBe("app");
    expect(tok.last4).toBe("2222");
    expect(tok.value).toBeUndefined();
    expect(row.linked).toBe(true);
    expect(JSON.stringify(view)).not.toContain(REPLIES_TOKEN);
    expect(JSON.stringify(s.audits)).not.toContain(REPLIES_TOKEN);
  });

  it("firebase: the service-account file is sealed whole and only its account email is shown; the plain values are shown", async () => {
    await saveField("FIREBASE_API_KEY", "AIzaSy-example", "u1");
    await saveField("FIREBASE_PROJECT_ID", "my-project", "u1");
    await saveField("FIREBASE_SERVICE_ACCOUNT_JSON", account, "u1");
    expect(s.rows.get("FIREBASE_SERVICE_ACCOUNT_JSON")).toMatchObject({ secret: true, valuePlain: null });
    const privateKey = (JSON.parse(account) as { private_key: string }).private_key;
    const view = await connectionsView();
    const text = JSON.stringify(view);
    expect(text).not.toContain("PRIVATE KEY");
    expect(text).not.toContain(privateKey.slice(40, 80));
    const row = view.rows.find((x) => x.key === "firebase")!;
    const file = row.fields.find((f) => f.name === "FIREBASE_SERVICE_ACCOUNT_JSON")!;
    expect(file.value).toBeUndefined();
    expect(file.account).toBe("svc@my-project.iam.gserviceaccount.com");
    expect(row.fields.find((f) => f.name === "FIREBASE_PROJECT_ID")!.value).toBe("my-project");
    expect(JSON.stringify(s.audits)).not.toContain("PRIVATE KEY");
  });

  it("a bad value is refused with a sentence that never repeats it", async () => {
    await expect(saveField("REPLIES_BASE_URL", "http://chat.zakiai.io", "u1")).rejects.toThrow("https");
    await expect(saveField("FIREBASE_SERVICE_ACCOUNT_JSON", "not json at all", "u1")).rejects.not.toThrow(/not json at all/);
    expect(s.rows.size).toBe(0);
  });
});

describe("the screen beats the environment; the environment is the fallback", () => {
  it("replies", async () => {
    process.env.REPLIES_BASE_URL = "https://env.example.com";
    process.env.REPLIES_TOKEN = "env-token-ENV1ENV2ENV3";
    await reloadOverlay();
    expect(process.env.REPLIES_BASE_URL).toBe("https://env.example.com");
    await saveField("REPLIES_BASE_URL", "https://env.example.com", "u1");
    await saveField("REPLIES_TOKEN", REPLIES_TOKEN, "u1");
    expect(process.env.REPLIES_TOKEN).toBe(REPLIES_TOKEN);
    await clearField("REPLIES_TOKEN", "u1");
    expect(process.env.REPLIES_TOKEN).toBe("env-token-ENV1ENV2ENV3");
  });
  it("firebase", async () => {
    process.env.FIREBASE_PROJECT_ID = "from-env";
    await reloadOverlay();
    expect((await connectionsView()).rows.find((x) => x.key === "firebase")!.fields.find((f) => f.name === "FIREBASE_PROJECT_ID")!.source).toBe("env");
    await saveField("FIREBASE_PROJECT_ID", "from-screen", "u1");
    expect(process.env.FIREBASE_PROJECT_ID).toBe("from-screen");
    await clearField("FIREBASE_PROJECT_ID", "u1");
    expect(process.env.FIREBASE_PROJECT_ID).toBe("from-env");
  });
});

describe("«اختبر الربط» only reads", () => {
  it("replies: nothing saved → the missing-key sentence and no call at all", async () => {
    const t = trap(() => new Response("{}"));
    const r = await testRow("replies", "u1", t.fetchImpl);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("ناقص: «عنوان نظام الردود» و «توكن المستخدم»");
    expect(t.calls).toEqual([]);
  });

  it("replies: ONE GET to the open-conversations counts, with the token as a header and never in the address; no message is posted", async () => {
    await saveField("REPLIES_BASE_URL", "https://chat.zakiai.io", "u1");
    await saveField("REPLIES_ACCOUNT_ID", "2", "u1");
    await saveField("REPLIES_TOKEN", REPLIES_TOKEN, "u1");
    const t = trap(() => new Response(JSON.stringify({ meta: { unassigned_count: 3, all_count: 9 } }), { status: 200 }));
    const r = await testRow("replies", "u1", t.fetchImpl);
    expect(r.ok).toBe(true);
    expect(r.message).toContain("3 محادثة منتظرة");
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]!.method).toBe("GET");
    expect(t.calls[0]!.url.startsWith("https://chat.zakiai.io/api/v1/accounts/2/conversations/meta?status=open")).toBe(true);
    expect(t.calls[0]!.url).not.toContain(REPLIES_TOKEN);
    expect(t.calls[0]!.url).not.toMatch(/messages/);
    expect(JSON.stringify(r)).not.toContain(REPLIES_TOKEN);
    expect(JSON.stringify(s.audits)).not.toContain(REPLIES_TOKEN);
  });

  it("replies: a refused token is said in words, with no token and no body", async () => {
    await saveField("REPLIES_BASE_URL", "https://chat.zakiai.io", "u1");
    await saveField("REPLIES_TOKEN", REPLIES_TOKEN, "u1");
    const t = trap(() => new Response("secret body", { status: 401 }));
    const r = await testRow("replies", "u1", t.fetchImpl);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain(REPLIES_TOKEN);
    expect(JSON.stringify(r)).not.toContain("secret body");
  });

  it("firebase: missing values are named, with no call", async () => {
    const t = trap(() => new Response("{}"));
    const r = await testRow("firebase", "u1", t.fetchImpl);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("ناقص: FIREBASE_API_KEY");
    expect(t.calls).toEqual([]);
  });

  it("firebase: all saved → only the access-token request to Google; no push is sent; the key never leaves", async () => {
    await saveField("FIREBASE_API_KEY", "AIzaSy-example", "u1");
    await saveField("FIREBASE_PROJECT_ID", "my-project", "u1");
    await saveField("FIREBASE_MESSAGING_SENDER_ID", "123456789012", "u1");
    await saveField("FIREBASE_APP_ID", "1:123456789012:web:abc123", "u1");
    await saveField("FIREBASE_VAPID_KEY", "public-vapid-key-example", "u1");
    await saveField("FIREBASE_SERVICE_ACCOUNT_JSON", account, "u1");
    const t = trap(() => new Response(JSON.stringify({ access_token: "test-access-token-XYZ", expires_in: 3600 }), { status: 200 }));
    const r = await testRow("firebase", "u1", t.fetchImpl);
    expect(r.ok).toBe(true);
    expect(t.calls.map((c) => c.url)).toEqual(["https://oauth2.googleapis.com/token"]);
    expect(t.calls.some((c) => c.url.includes("fcm.googleapis.com"))).toBe(false);
    expect(JSON.stringify(r)).not.toContain("PRIVATE KEY");
    expect(JSON.stringify(r)).not.toContain("test-access-token-XYZ");
  });
});

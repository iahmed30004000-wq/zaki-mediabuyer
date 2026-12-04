/**
 * D193 — three small things on the settings pages:
 *  1. «الربط ← n8n»: the address and the API key are saved sealed like every other key (the site's value wins over the server's); «اختبر» reads the workflow list with the key (read only);
 *     the readiness row «n8n (فحص الحالة)» goes from «ناقص» to «اشتغل» only after both are saved AND the test passed.
 *  2. «بريد المالك»: a site setting (default: the owner account's own address, read from the users table); it never changes an account or a role; the site's value wins over OWNER_EMAIL.
 *  3. The Meta version: the site's value wins over the server's, then the default (v27.0); the compose files default to v27.0.
 * Every address here is a fake `@example.test` one. Nothing leaves: the global fetch is a trap.
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as el } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";

type Row = Record<string, unknown>;
type U = { id: string; email: string; role: string; active: boolean; createdAt: Date };
const h = vi.hoisted(() => ({
  conn: new Map<string, Row>(),
  settings: new Map<string, Row>(),
  audits: [] as { actor: Row; action: string; target: Row; change: Row }[],
  users: [] as { id: string; email: string; role: string; active: boolean; createdAt: Date }[],
  userWrites: 0,
  created: [] as unknown[],
  down: false,
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/server/db", () => {
  const userWrite = async () => {
    h.userWrites++;
    return {};
  };
  const tx = {
    connectionSetting: {
      findMany: async (a?: { where?: { name?: { in?: string[] } } }) => {
        const names = a?.where?.name?.in;
        return [...h.conn.values()].filter((r) => !names || names.includes(String(r.name)));
      },
      upsert: async ({ where, create, update }: { where: { name: string }; create: Row; update: Row }) => void h.conn.set(where.name, { ...(h.conn.get(where.name) ?? create), ...update, updatedAt: new Date() }),
      deleteMany: async ({ where }: { where: { name: string } }) => void h.conn.delete(where.name),
    },
    setting: {
      findUnique: async ({ where }: { where: { key: string } }) => {
        if (h.down) throw new Error("down");
        return h.settings.get(where.key) ?? null;
      },
      upsert: async ({ where, create, update }: { where: { key: string }; create: Row; update: Row }) => void h.settings.set(where.key, { ...(h.settings.get(where.key) ?? create), ...update }),
    },
    settingVersion: { create: async () => ({}) },
    user: {
      count: async () => h.users.length,
      create: async ({ data }: { data: unknown }) => (h.created.push(data), { id: "u-new", role: "OWNER", sessionVer: 1 }),
      findMany: async () => [],
      findUnique: async ({ where }: { where: { id: string } }) => h.users.find((u) => u.id === where.id) ?? null,
      findFirst: async ({ where, orderBy }: { where: { id?: string; role?: string; active?: boolean }; orderBy?: unknown }) => {
        const list = h.users.filter((u) => (where.id === undefined || u.id === where.id) && (where.role === undefined || u.role === where.role) && (where.active === undefined || u.active === where.active));
        return (orderBy ? [...list].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()) : list)[0] ?? null;
      },
      update: userWrite,
      updateMany: userWrite,
      upsert: userWrite,
      delete: userWrite,
      deleteMany: userWrite,
    },
    auditLog: {
      findMany: async ({ where }: { where: { action: string; targetId: string } }) =>
        h.audits
          .filter((a) => a.action === where.action && (a.target as { id?: string }).id === where.targetId)
          .map((a) => ({ createdAt: new Date(), after: (a.change as { after?: unknown })?.after ?? null }))
          .reverse(),
    },
    $transaction: async (fn: (t: unknown) => Promise<unknown>) => fn(tx),
  };
  return { db: tx };
});
vi.mock("@/server/audit", () => ({ audit: async (actor: Row, action: string, target: Row, change: Row) => void h.audits.push({ actor, action, target, change }) }));
vi.mock("@/server/team", () => ({ hashInvite: (s: string) => s }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => ({ id: "u-owner", role: "OWNER" }),
  startSession: async () => undefined,
  verifyPassword: async () => null,
}));
vi.mock("@/jobs/meta-sync", () => ({ metaToken: async () => null }));
vi.mock("@/server/write-mode", () => ({ refreshWriteMode: async () => ({ mode: "dry_run", confirmedAt: null, by: null }) }));
vi.mock("@/server/assistant/config", () => ({ assistantConfigured: async () => false, externalModelsOff: () => false }));
vi.mock("@/server/connection-status", () => ({ connectionStatuses: async () => ({}) }));

import { cleanOwnerEmail, effectiveOwnerEmail, ownerEmailView } from "@/core/owner-email";
import { integrationOf, missingGroups } from "@/core/readiness";
import { SYSTEM_WORDS, rowOf } from "@/core/connections";
import { metaVersionNotice, splitFields } from "@/core/connections-list";
import { DEFAULT_API_VERSION } from "@/core/meta-versions";
import { PAGE_GUIDE } from "@/lib/guide";
import { resetApiVersionWarnings, resolveApiVersion } from "@/meta/api-version";
import { clearField, connectionsView, reloadOverlay, saveField } from "@/server/connections";
import { testRow } from "@/server/connection-tests";
import { loadReadiness } from "@/lib/readiness-view";
import { loadOwnerEmailView, ownerEmailForSignIn } from "@/server/owner-email";
import { openSecret } from "@/server/secrets";
import { ToastProvider } from "@/components/ui/toast";
import { OwnerEmailCard } from "@/components/settings/owner-email-card";
import { POST as settingsPost } from "@/app/api/settings/[key]/route";
import { POST as loginPost } from "@/app/api/auth/login/route";

const outbound = vi.fn(async () => {
  throw new Error("OUTBOUND CALL — nothing may leave in a test");
});
const saved = { ...process.env };
const KEY = "n8n-api-key-abcdef123456";
const SECRET = "whsec-demo-value-1234567890";
const BASE = "https://n8n.example.com";
const NAMES = ["N8N_BASE_URL", "N8N_WEBHOOK_SECRET", "N8N_ALLOWED_PATHS", "N8N_API_KEY", "META_API_VERSION", "OWNER_EMAIL"];

const user = (id: string, email: string, role: string, day: number): U => ({ id, email, role, active: true, createdAt: new Date(2026, 0, day) });

beforeEach(() => {
  vi.stubGlobal("fetch", outbound);
  outbound.mockClear();
  h.conn.clear();
  h.settings.clear();
  h.audits.length = 0;
  h.users.length = 0;
  h.userWrites = 0;
  h.created.length = 0;
  h.down = false;
  process.env.SECRETS_MASTER_KEY = randomBytes(32).toString("base64");
  for (const n of NAMES) delete process.env[n];
  resetApiVersionWarnings();
});
afterEach(async () => {
  vi.unstubAllGlobals();
  h.conn.clear();
  await reloadOverlay();
  process.env = { ...saved };
});

// ───────────────────────────── 1 · n8n ─────────────────────────────

describe("n8n: the address and the API key on the card", () => {
  it("the key is a main field with the owner's name for it (not an «extra» folded away), sealed like the other secrets", async () => {
    const f = rowOf("n8n")!.fields.find((x) => x.name === "N8N_API_KEY")!;
    expect(f.label).toBe("مفتاح n8n (API)");
    expect(rowOf("n8n")!.fields.find((x) => x.name === "N8N_BASE_URL")!.label).toBe("عنوان n8n");
    expect(SYSTEM_WORDS.n8n!.extra).not.toContain("N8N_API_KEY");
    expect(splitFields("n8n", rowOf("n8n")!.fields).main.map((x) => x.name)).toContain("N8N_API_KEY");
    await saveField("N8N_API_KEY", KEY, "u-owner");
    const row = h.conn.get("N8N_API_KEY")!;
    expect(row).toMatchObject({ secret: true, valuePlain: null });
    expect(String(row.valueEnc)).not.toContain(KEY);
    expect(openSecret("N8N_API_KEY", row.valueEnc as never)).toBe(KEY);
    expect(JSON.stringify(h.audits)).not.toContain(KEY);
    expect(JSON.stringify(await connectionsView())).not.toContain(KEY);
  });
  it("the site's value wins over the server's; «امسح» gives the server's back", async () => {
    process.env.N8N_API_KEY = "server-key-1234567890abcd";
    process.env.N8N_BASE_URL = "https://old.example.com";
    await saveField("N8N_API_KEY", KEY, "u-owner");
    await saveField("N8N_BASE_URL", BASE, "u-owner");
    expect(process.env.N8N_API_KEY).toBe(KEY);
    expect(process.env.N8N_BASE_URL).toBe(BASE);
    await clearField("N8N_API_KEY", "u-owner");
    expect(process.env.N8N_API_KEY).toBe("server-key-1234567890abcd");
  });
});

describe("n8n: «اختبر» reads the workflow list, read only", () => {
  const spy = (answer: () => Response | Promise<Response> = () => new Response(JSON.stringify({ data: [], nextCursor: null }))) => {
    const calls: { url: string; method: string; headers: Record<string, string>; redirect?: string; body?: unknown }[] = [];
    const f = (async (u: unknown, init?: RequestInit) => {
      calls.push({ url: String(u), method: init?.method ?? "GET", headers: (init?.headers ?? {}) as Record<string, string>, redirect: init?.redirect, body: init?.body });
      return String(u).endsWith("/healthz") ? new Response("{\"status\":\"ok\"}") : answer();
    }) as unknown as typeof fetch;
    return { f, calls };
  };
  const both = async () => {
    await saveField("N8N_BASE_URL", BASE, "u-owner");
    await saveField("N8N_API_KEY", KEY, "u-owner");
    await saveField("N8N_WEBHOOK_SECRET", SECRET, "u-owner");
  };

  it("GET <address>/api/v1/workflows?limit=1 with the key in X-N8N-API-KEY: no body, no write method, no redirect followed, no webhook touched", async () => {
    await both();
    const s = spy();
    const r = await testRow("n8n", "u-owner", s.f);
    expect(r).toMatchObject({ ok: true, apiOk: true });
    const call = s.calls.find((c) => c.url.includes("/api/v1/"))!;
    expect(call.url).toBe(`${BASE}/api/v1/workflows?limit=1`);
    expect(call.method).toBe("GET");
    expect(call.headers["X-N8N-API-KEY"]).toBe(KEY);
    expect(call.redirect).toBe("manual");
    expect(call.body).toBeUndefined();
    expect(s.calls.every((c) => c.method === "GET" && !c.url.includes("/webhook"))).toBe(true);
    expect(s.calls.some((c) => c.url.endsWith("/healthz") && Object.keys(c.headers).length === 0)).toBe(true); // the health read carries no key
    expect(outbound).not.toHaveBeenCalled();
  });
  it("the key is never in the sentence, the audit, or the logs; the audit keeps ok + apiOk + the sentence", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await both();
    for (const f of [spy().f, spy(() => new Response("", { status: 401 })).f, spy(() => { throw new Error(`boom ${KEY}`); }).f]) {
      const r = await testRow("n8n", "u-owner", f);
      expect(r.message).not.toContain(KEY);
      expect(r.message).not.toContain(SECRET);
    }
    const tests = h.audits.filter((a) => a.action === "connection.test");
    expect(tests).toHaveLength(3);
    expect(tests[0]!.change).toEqual({ after: { ok: true, message: expect.any(String), apiOk: true } });
    expect(JSON.stringify(h.audits)).not.toContain(KEY);
    for (const spyFn of [log, warn, err]) expect(JSON.stringify(spyFn.mock.calls)).not.toContain(KEY);
    vi.restoreAllMocks();
  });
  it("says what happened in one short Arabic sentence: accepted, key refused, API closed, address silent, a redirect, an odd answer", async () => {
    await both();
    const say = async (f: typeof fetch) => (await testRow("n8n", "u", f)).message;
    expect(await say(spy().f)).toContain("المفتاح مقبول");
    expect(await say(spy(() => new Response("", { status: 401 })).f)).toContain("رفض المفتاح");
    expect(await say(spy(() => new Response("", { status: 403 })).f)).toContain("رفض المفتاح");
    expect(await say(spy(() => new Response("", { status: 404 })).f)).toContain("الـ API مش مفتوح");
    expect(await say(spy(() => new Response("", { status: 302, headers: { location: "https://evil.example.org" } })).f)).toContain("تحويل");
    expect(await say(spy(() => new Response("<html>", { status: 200 })).f)).toContain("مش متوقّع");
    expect(await say(spy(() => { throw new Error("x"); }).f)).toContain("n8n");
    expect(await testRow("n8n", "u", spy(() => new Response("", { status: 401 })).f)).toMatchObject({ ok: false, apiOk: false });
    expect(await testRow("n8n", "u", spy(() => new Response("", { status: 500 })).f)).toMatchObject({ ok: false, apiOk: false });
  });
  it("the key alone (no signing secret) is enough to test it; no key keeps the old single health read and records no apiOk", async () => {
    await saveField("N8N_BASE_URL", BASE, "u-owner");
    await saveField("N8N_API_KEY", KEY, "u-owner");
    const keyOnly = spy();
    expect(await testRow("n8n", "u", keyOnly.f)).toMatchObject({ ok: true, apiOk: true });
    await clearField("N8N_API_KEY", "u-owner");
    await saveField("N8N_WEBHOOK_SECRET", SECRET, "u-owner");
    const none = spy();
    const r = await testRow("n8n", "u", none.f);
    expect(r.ok).toBe(true);
    expect(r.apiOk).toBeUndefined();
    expect(none.calls.map((c) => c.url)).toEqual([`${BASE}/healthz`]);
    const last = h.audits.filter((a) => a.action === "connection.test").at(-1)!;
    expect(last.change).toEqual({ after: { ok: true, message: expect.any(String) } });
  });
  it("an address that is not https, or a missing address, never reaches the network", async () => {
    const s = spy();
    expect((await testRow("n8n", "u", s.f)).message).toContain("عنوان n8n");
    process.env.N8N_BASE_URL = "http://n8n.example.com";
    process.env.N8N_API_KEY = KEY;
    expect((await testRow("n8n", "u", s.f)).ok).toBe(false);
    expect(s.calls).toEqual([]);
  });
});

describe("n8n: the readiness row «n8n (فحص الحالة)»", () => {
  const row = async () => (await loadReadiness(process.env)).rows.find((r) => r.key === "n8nApi")!;
  const ok = (): typeof fetch => (async (u: unknown) => (String(u).endsWith("/healthz") ? new Response("{}") : new Response(JSON.stringify({ data: [] })))) as unknown as typeof fetch;

  it("missing → saved but not tested → connected after the test passes (and a refused key says so)", async () => {
    expect(await row()).toMatchObject({ linked: false });
    expect((await row()).missing.join(" ")).toContain("n8n");
    await saveField("N8N_BASE_URL", BASE, "u-owner");
    expect(await row()).toMatchObject({ linked: false }); // an address alone is not it
    await saveField("N8N_API_KEY", KEY, "u-owner");
    // both saved from the site: the key is there (read from what was saved, not from the server) — no real call yet
    expect(missingGroups(integrationOf("n8nApi"), process.env)).toEqual([]);
    let r = await row();
    expect(r).toMatchObject({ linked: true });
    expect(r.last.at).toBeNull();
    // a refused key is a failed real call
    await testRow("n8n", "u-owner", (async (u: unknown) => (String(u).endsWith("/healthz") ? new Response("{}") : new Response("", { status: 401 }))) as unknown as typeof fetch);
    r = await row();
    expect(r.last).toMatchObject({ ok: false });
    // accepted: the real call worked
    await testRow("n8n", "u-owner", ok());
    r = await row();
    expect(r).toMatchObject({ linked: true, last: { ok: true } });
    expect(r.last.at).not.toBeNull();
    expect(JSON.stringify(r)).not.toContain(KEY);
  });
  it("a test that never tried the key (no key then) does not make it «اشتغل»", async () => {
    await saveField("N8N_BASE_URL", BASE, "u-owner");
    await saveField("N8N_WEBHOOK_SECRET", SECRET, "u-owner");
    await testRow("n8n", "u-owner", ok());
    await saveField("N8N_API_KEY", KEY, "u-owner");
    expect((await row()).last.at).toBeNull();
  });
  it("the server's own values count too (the row is not site-only)", async () => {
    process.env.N8N_BASE_URL = BASE;
    process.env.N8N_API_KEY = KEY;
    expect(await row()).toMatchObject({ linked: true });
  });
});

// ───────────────────────────── 2 · بريد المالك ─────────────────────────────

describe("بريد المالك: the pure rules", () => {
  it("an address is checked: one @, a dotted domain, no spaces; cleaned to lower case", () => {
    expect(cleanOwnerEmail("  Boss@Example.TEST ")).toBe("boss@example.test");
    for (const bad of ["", "boss", "boss@", "@example.test", "a b@example.test", "boss@example", "a@@example.test", "boss@example..test", 5, null, undefined]) expect(cleanOwnerEmail(bad), String(bad)).toBeNull();
    expect(cleanOwnerEmail(`${"a".repeat(250)}@example.test`)).toBeNull();
  });
  it("the site's saved address wins over the server's; empty = the server's exactly as before", () => {
    expect(effectiveOwnerEmail("site@example.test", "Server@Example.test")).toBe("site@example.test");
    expect(effectiveOwnerEmail(null, " Server@Example.test ")).toBe("server@example.test");
    expect(effectiveOwnerEmail(null, "")).toBeNull();
    expect(effectiveOwnerEmail(null, undefined)).toBeNull();
  });
  it("the view says which one wins, and the default is the owner account's address", () => {
    const a = ownerEmailView({ saved: "site@example.test", env: "server@example.test", account: "owner@example.test" });
    expect(a).toMatchObject({ shown: "site@example.test", effective: "site@example.test", source: "site" });
    expect(a.note).toContain("الموقع بيغلب السيرفر");
    const same = ownerEmailView({ saved: "a@example.test", env: "A@example.test", account: null });
    expect(same.note).not.toContain("مختلف");
    const server = ownerEmailView({ saved: null, env: "server@example.test", account: "owner@example.test" });
    expect(server).toMatchObject({ shown: "owner@example.test", effective: "server@example.test", source: "server" });
    expect(server.note).toContain("السيرفر");
    const none = ownerEmailView({ saved: null, env: undefined, account: "owner@example.test" });
    expect(none).toMatchObject({ shown: "owner@example.test", effective: null, source: "none" });
  });
});

describe("بريد المالك: saved from the site, read at runtime", () => {
  const save = (value: unknown) => settingsPost(new Request("http://x.test/api/settings/owner.email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ value }) }), { params: Promise.resolve({ key: "owner.email" }) });

  it("the card's default is the address of the owner account read from the users table — the signed-in owner's, else the oldest active owner", async () => {
    h.users.push(user("u-a", "first@example.test", "OWNER", 1), user("u-b", "second@example.test", "OWNER", 2), user("u-c", "ads@example.test", "ADS_MANAGER", 3));
    expect((await loadOwnerEmailView("u-b")).shown).toBe("second@example.test");
    expect((await loadOwnerEmailView("u-c")).shown).toBe("first@example.test"); // not an owner: the oldest owner's
    expect((await loadOwnerEmailView(null)).shown).toBe("first@example.test");
    h.users.length = 0;
    expect((await loadOwnerEmailView("u-a")).shown).toBe("");
  });
  it("saving: a bad address is refused with a sentence and nothing is saved; a good one is saved cleaned; null goes back to the server's", async () => {
    expect((await save("not-an-email")).status).toBe(400);
    expect(h.settings.has("owner.email")).toBe(false);
    expect((await save(`${"a".repeat(300)}@example.test`)).status).toBe(400);
    expect((await save(42)).status).toBe(400);
    expect((await save("  New.Owner@Example.TEST ")).status).toBe(200);
    expect(h.settings.get("owner.email")!.value).toBe("new.owner@example.test");
    expect(h.audits.some((a) => a.action === "setting.set" && (a.target as { id?: string }).id === "owner.email")).toBe(true);
    process.env.OWNER_EMAIL = "server@example.test";
    expect(await ownerEmailForSignIn()).toBe("new.owner@example.test");
    expect((await save(null)).status).toBe(200);
    expect(await ownerEmailForSignIn()).toBe("server@example.test");
  });
  it("existing owner accounts keep their role when the setting changes — set, changed, cleared: no account is written at all", async () => {
    h.users.push(user("u-a", "owner@example.test", "OWNER", 1), user("u-b", "partner@example.test", "OWNER", 2), user("u-c", "ads@example.test", "ADS_MANAGER", 3));
    const before = JSON.stringify(h.users);
    for (const v of ["other@example.test", "owner@example.test", "partner@example.test", null]) expect((await save(v)).status).toBe(200);
    expect(h.userWrites).toBe(0);
    expect(JSON.stringify(h.users)).toBe(before);
    expect(h.users.filter((u) => u.role === "OWNER").map((u) => u.id)).toEqual(["u-a", "u-b"]);
    expect(h.created).toHaveLength(0);
  });
  it("when the saved address differs from OWNER_EMAIL the page says the site's wins", async () => {
    h.users.push(user("u-a", "owner@example.test", "OWNER", 1));
    process.env.OWNER_EMAIL = "server@example.test";
    await save("site@example.test");
    const v = await loadOwnerEmailView("u-a");
    expect(v).toMatchObject({ source: "site", effective: "site@example.test", saved: "site@example.test" });
    expect(v.note).toContain("الموقع بيغلب السيرفر");
  });
  it("a database that cannot answer never stops the sign-in: the server's value counts", async () => {
    process.env.OWNER_EMAIL = "server@example.test";
    await save("site@example.test");
    h.down = true;
    expect(await ownerEmailForSignIn()).toBe("server@example.test");
  });
  const card = (view: ReturnType<typeof ownerEmailView>) => render(el(ToastProvider, null, el(OwnerEmailCard, { view })));
  it("the card draws the field, the sentence, the guarantee about roles, and its tour target", () => {
    const out = card(ownerEmailView({ saved: "site@example.test", env: "server@example.test", account: "owner@example.test" }));
    expect(out).toContain('data-tour="owner-email"');
    expect(out).toContain("بريد المالك");
    expect(out).toContain("الموقع بيغلب السيرفر");
    expect(out).toContain("ما بيغيّر ولا بيشيل دور أي حساب موجود");
    expect(out).toContain("امسح المحفوظ"); // there is a saved value to clear
    expect(card(ownerEmailView({ saved: null, env: undefined, account: "owner@example.test" }))).not.toContain("امسح المحفوظ");
    expect(PAGE_GUIDE.settings.tour.map((s) => s.target)).toContain("owner-email");
  });
});

describe("بريد المالك: the first sign-in on an empty system", () => {
  const login = (email: string) => loginPost(new Request("http://x.test/api/auth/login", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.9" }, body: JSON.stringify({ email, password: "correct-horse-1" }) }));
  afterEach(() => vi.unstubAllEnvs());

  it("the saved address is the one that may become the owner, even when OWNER_EMAIL says another; empty falls back to OWNER_EMAIL", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("OWNER_EMAIL", "server@example.test");
    h.settings.set("owner.email", { value: "site@example.test" });
    expect((await login("server@example.test")).status).toBe(403);
    expect(h.created).toHaveLength(0);
    expect((await login("site@example.test")).status).toBe(200);
    expect(h.created).toHaveLength(1);
    h.created.length = 0;
    h.settings.clear();
    expect((await login("site@example.test")).status).toBe(403);
    expect((await login("server@example.test")).status).toBe(200);
  });
  it("nothing named anywhere in production: still no account (the old rule)", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("OWNER_EMAIL", "");
    expect((await login("visitor@example.test")).status).toBe(403);
    expect(h.created).toHaveLength(0);
  });
});

// ───────────────────────────── 3 · Meta version ─────────────────────────────

describe("الإصدار: the site's value, then the server's, then the default (v27.0)", () => {
  const field = async () => (await connectionsView()).rows.find((r) => r.key === "meta")!.fields.find((f) => f.name === "META_API_VERSION")!;

  it("the compose defaults (v24.0 from before) are the server's value: the site's saved value still wins over it, at the call and on the page", async () => {
    process.env.META_API_VERSION = "v24.0"; // what the old compose default put in the container
    const lines: string[] = [];
    await saveField("META_API_VERSION", "v26.0", "u-owner");
    expect(resolveApiVersion(undefined, (l) => lines.push(l))).toBe("v26.0");
    expect(lines).toEqual([]); // the server's bad value is shadowed: nothing to warn about
    const f = await field();
    expect(f).toMatchObject({ source: "app", value: "v26.0" });
    expect(metaVersionNotice(f.value, f.source)).toBeNull();
    await clearField("META_API_VERSION", "u-owner");
    // «امسح»: the server's value is back, and it is outside the accepted list → v27.0 with ONE warning
    expect(resolveApiVersion(undefined, (l) => lines.push(l))).toBe(DEFAULT_API_VERSION);
    expect(resolveApiVersion(undefined, (l) => lines.push(l))).toBe(DEFAULT_API_VERSION);
    expect(lines).toHaveLength(1);
    const g = await field();
    expect(g.source).toBe("env");
    expect(metaVersionNotice(g.value, g.source)).toContain("جاي من إعدادات الخادم");
  });
  it("site over server over default, with every accepted version", async () => {
    expect(resolveApiVersion()).toBe("v27.0"); // nothing anywhere
    process.env.META_API_VERSION = "v26.0";
    expect(resolveApiVersion()).toBe("v26.0"); // the server's
    await saveField("META_API_VERSION", "v25.0", "u-owner");
    expect(resolveApiVersion()).toBe("v25.0"); // the site's
    await saveField("META_API_VERSION", "v27.0", "u-owner");
    expect(resolveApiVersion()).toBe("v27.0");
    expect((await field()).source).toBe("app");
  });
  it("the page tells the truth about the source: the site's value says «محفوظ بالموقع», the server's says «من إعدادات الخادم»", () => {
    expect(metaVersionNotice("v24.0", "app")).toContain("محفوظ بالموقع");
    expect(metaVersionNotice("v24.0", "env")).toContain("جاي من إعدادات الخادم");
    expect(metaVersionNotice("v24.0", "app")).toContain("والموقع بيستعمل v27.0");
  });
  it("every compose file and the example env default the version to v27.0 — the one in meta-versions.ts", () => {
    expect(DEFAULT_API_VERSION).toBe("v27.0");
    for (const file of ["docker-compose.prod.yml", "docker-compose.yml", ".env.example"]) {
      let text = "";
      try {
        text = readFileSync(file, "utf8");
      } catch {
        continue; // a compose file this repo does not have
      }
      for (const line of text.split("\n").filter((l) => l.includes("META_API_VERSION") && !l.trim().startsWith("#"))) {
        expect(line, `${file}: ${line}`).toMatch(/v27\.0/);
        expect(line, file).not.toMatch(/v2[0-6]\./);
      }
      expect(text, file).not.toContain("v24.0");
    }
  });
});

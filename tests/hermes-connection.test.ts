/**
 * T7 · D158 — Hermes is entered on the «الربط» screen (the owner confirmed it runs on his server since 30/11; D121 is cancelled): its address, its key (sealed, never echoed) and,
 * as the alternative route, its own Telegram chat number. Saved wins, then the server value. The «اختبر الربط» is READ-ONLY: one plain GET of the address (no key in it) and
 * Telegram's getMe/getChat — no request and no message is ever sent to Hermes. D136 stands: nothing here moves where an alert goes. The global fetch is a trap.
 */
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ conn: new Map<string, Row>(), audits: [] as Row[] }));
vi.mock("@/server/db", () => ({
  db: {
    connectionSetting: {
      findMany: async (a?: { where?: { name?: { in?: string[] } } }) => {
        const names = a?.where?.name?.in;
        return [...h.conn.values()].filter((r) => !names || names.includes(String(r.name)));
      },
      upsert: async ({ where, create, update }: { where: { name: string }; create: Row; update: Row }) => void h.conn.set(where.name, { ...(h.conn.get(where.name) ?? create), ...update, updatedAt: new Date("2026-12-02T10:00:00Z") }),
      deleteMany: async ({ where }: { where: { name: string | { in: string[] } } }) => {
        for (const n of typeof where.name === "string" ? [where.name] : where.name.in) h.conn.delete(n);
      },
    },
    user: { findMany: async () => [] },
  },
}));
vi.mock("@/server/audit", () => ({ audit: async (actor: Row, action: string, target: Row, change: Row) => void h.audits.push({ actor, action, target, change }) }));
vi.mock("@/server/connection-status", () => ({ connectionStatuses: async () => ({}) }));
vi.mock("@/server/oms-beat", () => ({ loadOmsBeat: async () => undefined }));

import { telegramFromEnv } from "@/adapters/telegram";
import { hermesChatFromEnv, hermesFromEnv } from "@/adapters/hermes";
import { checkChatId } from "@/core/chat-ids";
import { checkValue, fieldOf, isSecretField, pairedSecrets, rowOf } from "@/core/connections";
import { INTEGRATIONS, isLinked } from "@/core/readiness";
import { clearField, connectionsView, reloadOverlay, saveField } from "@/server/connections";
import { testRow } from "@/server/connection-tests";
import { openSecret } from "@/server/secrets";

const outbound = vi.fn(async () => {
  throw new Error("OUTBOUND CALL — nothing may leave in a test");
});
const saved = { ...process.env };
const NAMES = ["HERMES_BASE_URL", "HERMES_TOKEN", "TELEGRAM_HERMES_CHAT_ID"];
const KEY = "hermes-key-demo-1234567890";
const BOT = "123456789:AA-demo-bot-token-value";

beforeEach(() => {
  vi.stubGlobal("fetch", outbound);
  outbound.mockClear();
  h.conn.clear();
  h.audits.length = 0;
  process.env.SECRETS_MASTER_KEY = randomBytes(32).toString("base64");
  for (const n of [...NAMES, "TELEGRAM_BOT_TOKEN", "TELEGRAM_OWNER_CHAT_ID"]) delete process.env[n];
});
afterEach(async () => {
  vi.unstubAllGlobals();
  h.conn.clear();
  await reloadOverlay();
  process.env = { ...saved };
});

describe("what the owner may write", () => {
  it("is ONE card with the three Hermes settings (D158 — D121 cancelled); the key sealed, the address and the chat plain", () => {
    expect(rowOf("hermes")!.fields.map((f) => f.name)).toEqual(NAMES);
    expect(NAMES.map((n) => isSecretField(fieldOf(n)!))).toEqual([false, true, false]);
    expect(rowOf("hermes")!.testable).toBe(true);
    expect(INTEGRATIONS.map((i) => i.key)).toContain("hermes");
  });
  it("the address: https and the site itself; the chat: a whole number (a group's is negative), never a user name", () => {
    expect(checkValue(fieldOf("HERMES_BASE_URL")!, "https://hermes.example.com/")).toEqual({ ok: true, value: "https://hermes.example.com" });
    for (const bad of ["http://hermes.example.com", "hermes.example.com", "https://u:p@hermes.example.com", "https://hermes.example.com?x=1"]) expect(checkValue(fieldOf("HERMES_BASE_URL")!, bad).ok, bad).toBe(false);
    expect(checkValue(fieldOf("TELEGRAM_HERMES_CHAT_ID")!, " -1001234567890 ")).toEqual({ ok: true, value: "-1001234567890" });
    for (const bad of ["@hermes", "12", "abc123456", "12.5", "1234 56789"]) expect(checkValue(fieldOf("TELEGRAM_HERMES_CHAT_ID")!, bad).ok, bad).toBe(false);
    expect(checkChatId("123456789")).toEqual({ ok: true, id: "123456789" });
  });
  it("a new address ends the key's pairing (a key is only meant for the host it was made for)", () => {
    expect(pairedSecrets("HERMES_BASE_URL")).toEqual(["HERMES_TOKEN"]);
  });
});

describe("saved from the site, read where it always was", () => {
  it("saved wins over the server value for the address, the key and the chat; «امسح» gives the server value back", async () => {
    process.env.HERMES_BASE_URL = "https://hermes.example.com/old";
    process.env.HERMES_TOKEN = "server-hermes-key-123456";
    process.env.TELEGRAM_BOT_TOKEN = BOT;
    process.env.TELEGRAM_HERMES_CHAT_ID = "-100111111111";
    expect(hermesFromEnv()).toMatchObject({ baseUrl: "https://hermes.example.com/old", token: "server-hermes-key-123456" });
    await saveField("HERMES_BASE_URL", "https://hermes.example.com", "u-owner");
    await saveField("HERMES_TOKEN", KEY, "u-owner");
    await saveField("TELEGRAM_HERMES_CHAT_ID", "-100222222222", "u-owner");
    expect(hermesFromEnv()).toMatchObject({ baseUrl: "https://hermes.example.com", token: KEY });
    expect(hermesChatFromEnv()).toMatchObject({ token: BOT, chatId: "-100222222222" });
    await clearField("TELEGRAM_HERMES_CHAT_ID", "u-owner");
    expect(hermesChatFromEnv()!.chatId).toBe("-100111111111");
  });
  it("the server value alone still works (the fallback), and nothing at all means not linked", async () => {
    expect(isLinked("hermes")).toBe(false);
    process.env.HERMES_BASE_URL = "https://hermes.example.com";
    process.env.HERMES_TOKEN = KEY;
    expect(hermesFromEnv()).not.toBeNull();
    expect(isLinked("hermes")).toBe(true);
  });
  it("a bad value saves nothing", async () => {
    await expect(saveField("HERMES_BASE_URL", "http://hermes.example.com", "u-owner")).rejects.toThrow(/https/);
    await expect(saveField("TELEGRAM_HERMES_CHAT_ID", "@hermes", "u-owner")).rejects.toThrow(/اسم المستخدم/);
    await expect(saveField("HERMES_TOKEN", "short", "u-owner")).rejects.toThrow();
    expect(h.conn.size).toBe(0);
  });
  it("the key is sealed at rest and never shown back (not in the view, not in the audit); the audit names the field only", async () => {
    await saveField("HERMES_TOKEN", KEY, "u-owner");
    await saveField("HERMES_BASE_URL", "https://hermes.example.com", "u-owner");
    const row = h.conn.get("HERMES_TOKEN")!;
    expect(row).toMatchObject({ secret: true, valuePlain: null });
    expect(String(row.valueEnc)).not.toContain(KEY);
    expect(openSecret("HERMES_TOKEN", row.valueEnc as never)).toBe(KEY);
    expect(JSON.stringify(await connectionsView())).not.toContain(KEY);
    expect(JSON.stringify(h.audits)).not.toContain(KEY);
    expect(h.audits.map((a) => (a.target as Row).id)).toEqual(["HERMES_TOKEN", "HERMES_BASE_URL"]);
  });
  it("D136: saving Hermes' settings moves no alert — the owner's chat is still the only destination", async () => {
    process.env.TELEGRAM_BOT_TOKEN = BOT;
    process.env.TELEGRAM_OWNER_CHAT_ID = "555555";
    const before = telegramFromEnv();
    await saveField("TELEGRAM_HERMES_CHAT_ID", "-100222222222", "u-owner");
    await saveField("HERMES_BASE_URL", "https://hermes.example.com", "u-owner");
    expect(telegramFromEnv()).toEqual(before);
    expect(telegramFromEnv()!.chatId).toBe("555555");
  });
});

describe("«اختبر الربط»: reads only — no request and no message reaches Hermes", () => {
  const spy = (status = 200) => {
    const calls: { url: string; method: string; headers: unknown; body: unknown }[] = [];
    const f = (async (u: unknown, init?: RequestInit) => (calls.push({ url: String(u), method: init?.method ?? "GET", headers: init?.headers, body: init?.body }), new Response("{\"ok\":true,\"result\":{\"username\":\"demo_bot\"}}", { status }))) as unknown as typeof fetch;
    return { f, calls };
  };
  it("says what is missing before it calls anyone", async () => {
    const s = spy();
    expect((await testRow("hermes", "u-owner", s.f)).message).toContain("عنوان هيرمز");
    process.env.HERMES_BASE_URL = "https://hermes.example.com";
    expect((await testRow("hermes", "u-owner", s.f)).message).toContain("مفتاح هيرمز");
    delete process.env.HERMES_BASE_URL;
    process.env.TELEGRAM_HERMES_CHAT_ID = "-100222222222";
    expect((await testRow("hermes", "u-owner", s.f)).message).toContain("مفتاح بوت تيليجرام");
    expect(s.calls).toEqual([]);
  });
  it("the address: ONE plain GET of its root — no key in it, no body, never a POST — and the sentence says no request was sent", async () => {
    process.env.HERMES_BASE_URL = "https://hermes.example.com";
    process.env.HERMES_TOKEN = KEY;
    const s = spy(404);
    const r = await testRow("hermes", "u-owner", s.f);
    expect(r.ok).toBe(true);
    expect(s.calls).toEqual([{ url: "https://hermes.example.com/", method: "GET", headers: undefined, body: undefined }]);
    expect(r.message).toContain("ما انبعت طلب");
    expect(r.message).not.toContain(KEY);
    expect(outbound).not.toHaveBeenCalled();
  });
  it("the chat: getMe and getChat only (never sendMessage), the bot key stays out of the sentence", async () => {
    process.env.TELEGRAM_BOT_TOKEN = BOT;
    process.env.TELEGRAM_HERMES_CHAT_ID = "-100222222222";
    const s = spy();
    const r = await testRow("hermes", "u-owner", s.f);
    expect(r.ok).toBe(true);
    expect(s.calls.map((c) => c.url.replace(BOT, "BOT"))).toEqual(["https://api.telegram.org/botBOT/getMe", "https://api.telegram.org/botBOT/getChat?chat_id=-100222222222"]);
    expect(s.calls.every((c) => c.method === "GET" && c.body === undefined)).toBe(true);
    expect(s.calls.some((c) => /send/i.test(c.url))).toBe(false);
    expect(r.message).not.toContain(BOT);
  });
  it("a refused, redirecting, silent or blind Hermes is said plainly", async () => {
    process.env.HERMES_BASE_URL = "https://hermes.example.com";
    process.env.HERMES_TOKEN = KEY;
    expect((await testRow("hermes", "u", (async () => new Response("", { status: 502 })) as unknown as typeof fetch)).ok).toBe(false);
    expect((await testRow("hermes", "u", (async () => new Response("", { status: 302, headers: { location: "https://evil.example.org" } })) as unknown as typeof fetch)).message).toContain("تحويل");
    expect((await testRow("hermes", "u", (async () => { throw new Error("x"); }) as unknown as typeof fetch)).message).toContain("هيرمز");
    delete process.env.HERMES_BASE_URL;
    delete process.env.HERMES_TOKEN;
    process.env.TELEGRAM_BOT_TOKEN = BOT;
    process.env.TELEGRAM_HERMES_CHAT_ID = "-100222222222";
    const blind = (async (u: unknown) => (String(u).includes("getChat") ? new Response("", { status: 400 }) : new Response("{\"ok\":true}"))) as unknown as typeof fetch;
    expect((await testRow("hermes", "u", blind)).message).toContain("ما بيشوف محادثة هيرمز");
  });
});

/**
 * T6 · D152 — the extra Telegram chats the bot may talk with are entered on the «الربط» screen. Validation, saved wins then the server value, the test only READS, and no alert
 * changes destination (the owner's chat stays the only one). Hermes' own chat is on ITS card, not on this list (D158 cancelled D121: Hermes runs). No message is sent: the global fetch is a trap.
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

import { allowedChats, telegramFromEnv } from "@/adapters/telegram";
import { checkChatId, checkChatList, MAX_ALLOWED_CHATS } from "@/core/chat-ids";
import { checkValue, fieldOf, FIELD_NAMES, rowOf, ROWS } from "@/core/connections";
import { clearField, reloadOverlay, saveField } from "@/server/connections";
import { testRow } from "@/server/connection-tests";

const outbound = vi.fn(async () => {
  throw new Error("OUTBOUND CALL — nothing may leave in a test");
});
const saved = { ...process.env };
const NAMES = ["TELEGRAM_ALLOWED_CHAT_IDS", "TELEGRAM_OWNER_CHAT_ID", "TELEGRAM_BOT_TOKEN"];
const BOT = "123456789:AAtesttoken";

beforeEach(() => {
  vi.stubGlobal("fetch", outbound);
  outbound.mockClear();
  h.conn.clear();
  h.audits.length = 0;
  process.env.SECRETS_MASTER_KEY = randomBytes(32).toString("base64");
  for (const n of NAMES) delete process.env[n];
});
afterEach(async () => {
  vi.unstubAllGlobals();
  h.conn.clear();
  await reloadOverlay();
  process.env = { ...saved };
});

describe("what the owner may write", () => {
  it("a chat number: whole number, a group's is negative; not a user name, not words", () => {
    expect(checkChatId("123456789")).toEqual({ ok: true, id: "123456789" });
    expect(checkChatId(" -1001234567890 ")).toEqual({ ok: true, id: "-1001234567890" });
    for (const bad of ["", "@zaki", "12", "12.5", "--1001234567890", "abc123456", "1234 56789", "123456789012345678901"]) expect(checkChatId(bad).ok, bad).toBe(false);
  });
  it("a list: lines, commas or spaces; duplicates dropped; empty and too long refused; the error names the line, never the text", () => {
    expect(checkChatList("123456789\n-1001234567890, 123456789")).toEqual({ ok: true, ids: ["123456789", "-1001234567890"] });
    expect(checkChatList(" \n").ok).toBe(false);
    expect(checkChatList("123456789\n@zaki")).toMatchObject({ ok: false, error: expect.stringContaining("السطر 2") });
    expect(checkChatList(Array.from({ length: MAX_ALLOWED_CHATS + 1 }, (_, i) => String(100000 + i)).join("\n")).ok).toBe(false);
  });
  it("is a field of the Telegram card, a plain list; Hermes' chat is NOT in it — it is a field of Hermes' own card (D158, which cancelled D121)", () => {
    expect(rowOf("telegram")!.fields.map((f) => f.name)).toContain("TELEGRAM_ALLOWED_CHAT_IDS");
    expect(fieldOf("TELEGRAM_ALLOWED_CHAT_IDS")!.kind).toBe("chatids");
    expect(checkValue(fieldOf("TELEGRAM_ALLOWED_CHAT_IDS")!, "111111\n222222")).toEqual({ ok: true, value: "111111,222222" });
    expect(rowOf("telegram")!.fields.map((f) => f.name)).not.toContain("TELEGRAM_HERMES_CHAT_ID");
    expect(rowOf("hermes")!.fields.map((f) => f.name)).toContain("TELEGRAM_HERMES_CHAT_ID");
    expect(FIELD_NAMES.filter((n) => /HERMES/.test(n)).sort()).toEqual(["HERMES_BASE_URL", "HERMES_TOKEN", "TELEGRAM_HERMES_CHAT_ID"]);
  });
});

describe("saved from the site, read where they always were", () => {
  it("the allowed chats: saved wins over the server value; the bot's allowed set follows; «امسح» gives the server value back", async () => {
    process.env.TELEGRAM_OWNER_CHAT_ID = "555555";
    process.env.TELEGRAM_ALLOWED_CHAT_IDS = "999999";
    await expect(saveField("TELEGRAM_ALLOWED_CHAT_IDS", "@zaki", "u-owner")).rejects.toThrow(/السطر 1/);
    expect(h.conn.size).toBe(0);
    await saveField("TELEGRAM_ALLOWED_CHAT_IDS", "111111\n-1002222222", "u-owner");
    expect(h.conn.get("TELEGRAM_ALLOWED_CHAT_IDS")).toMatchObject({ secret: false, valuePlain: "111111,-1002222222" });
    expect([...allowedChats()].sort()).toEqual(["-1002222222", "111111", "555555"]);
    await clearField("TELEGRAM_ALLOWED_CHAT_IDS", "u-owner");
    expect([...allowedChats()].sort()).toEqual(["555555", "999999"]);
  });
  it("D136: no alert changes destination — the owner's chat is still the only one the alerts use, whatever is saved here", async () => {
    process.env.TELEGRAM_BOT_TOKEN = BOT;
    process.env.TELEGRAM_OWNER_CHAT_ID = "555555";
    const before = telegramFromEnv();
    await saveField("TELEGRAM_ALLOWED_CHAT_IDS", "111111", "u-owner");
    expect(telegramFromEnv()).toEqual(before);
    expect(telegramFromEnv()!.chatId).toBe("555555");
  });
});

describe("«اختبر الربط»: reads only, nothing is sent", () => {
  const fake = (answers: Record<string, number> = {}) => {
    const calls: { url: string; method: string }[] = [];
    const f = (async (u: unknown, init?: RequestInit) => {
      const url = String(u);
      calls.push({ url, method: init?.method ?? "GET" });
      const status = answers[`${url.split("/").pop()!.split("?")[0]}${url.includes("chat_id=-100") ? ":hermes" : ""}`] ?? 200;
      return new Response(JSON.stringify({ ok: true, result: { username: "zaki_bot" } }), { status });
    }) as unknown as typeof fetch;
    return { f, calls };
  };
  it("Telegram: the other listed chats are READ too (getChat only), and one the bot cannot see does not fail the card", async () => {
    process.env.TELEGRAM_BOT_TOKEN = BOT;
    process.env.TELEGRAM_OWNER_CHAT_ID = "555555";
    process.env.TELEGRAM_ALLOWED_CHAT_IDS = "111111,-1002222222";
    const t = fake({ "getChat:hermes": 400 });
    const r = await testRow("telegram", "u", t.f);
    expect(r.ok).toBe(true);
    expect(r.message).toContain("1 من 2");
    expect(t.calls.map((c) => c.url.split("/").pop()!.split("?")[0])).toEqual(["getMe", "getChat", "getChat", "getChat"]);
    expect(t.calls.every((c) => c.method === "GET")).toBe(true);
    expect(outbound).not.toHaveBeenCalled();
  });
});

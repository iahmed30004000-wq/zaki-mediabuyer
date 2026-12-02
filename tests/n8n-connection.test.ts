/**
 * T6 · D151 — n8n is entered on the «الربط» screen: the address, the signing secret (sealed, never echoed), the list of webhook names (validated like the web list, D148),
 * and an optional read key. Saved wins, then the server value. The «اختبر الربط» only asks n8n's health address: no webhook is ever called. The global fetch is a trap.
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

import { checkValue, fieldOf, isSecretField, rowOf } from "@/core/connections";
import { checkN8nBase, checkWebhookList, checkWebhookName, MAX_N8N_PATHS } from "@/core/n8n-paths";
import { resolveTarget, siteConfigFrom } from "@/core/step-exec";
import { clearField, connectionsView, reloadOverlay, saveField } from "@/server/connections";
import { testRow } from "@/server/connection-tests";
import { openSecret } from "@/server/secrets";

const outbound = vi.fn(async () => {
  throw new Error("OUTBOUND CALL — nothing may leave in a test");
});
const saved = { ...process.env };
const NAMES = ["N8N_BASE_URL", "N8N_WEBHOOK_SECRET", "N8N_ALLOWED_PATHS", "N8N_API_KEY"];
const SECRET = "whsec-demo-value-1234567890";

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
  it("a webhook name: letters, digits, _ and -, lowercased; no star, no path, no address, no dot", () => {
    expect(checkWebhookName(" Daily-Ops_1 ")).toEqual({ ok: true, name: "daily-ops_1" });
    for (const bad of ["", "*", "daily/ops", "/webhook/x", "https://n8n.example.com/webhook/x", "a.b", "a b".replace(" ", ":"), "x?y=1", "ا".repeat(3), "a".repeat(81)]) expect(checkWebhookName(bad).ok, bad).toBe(false);
  });
  it("a list: lines, commas or spaces; duplicates dropped; empty and too long refused; the error names the line, never the text", () => {
    expect(checkWebhookList("daily-ops\nSales, daily-ops  stock")).toEqual({ ok: true, names: ["daily-ops", "sales", "stock"] });
    expect(checkWebhookList(" \n ").ok).toBe(false);
    expect(checkWebhookList("daily-ops\n*")).toMatchObject({ ok: false, error: expect.stringContaining("السطر 2") });
    expect(checkWebhookList(Array.from({ length: MAX_N8N_PATHS + 1 }, (_, i) => `w${i}`).join("\n")).ok).toBe(false);
  });
  it("the address: https and the site itself, nothing after it", () => {
    expect(checkN8nBase("https://n8n.example.com/")).toEqual({ ok: true, value: "https://n8n.example.com" });
    for (const bad of ["http://n8n.example.com", "n8n.example.com", "https://u:p@n8n.example.com", "https://n8n.example.com/webhook/x", "https://n8n.example.com?x=1", "https://n8n.example.com#a"]) expect(checkN8nBase(bad).ok, bad).toBe(false);
  });
  it("are the fields of one «n8n» card; the secret and the key are sealed, the rest plain", () => {
    expect(rowOf("n8n")!.fields.map((f) => f.name)).toEqual(NAMES);
    expect(NAMES.map((n) => isSecretField(fieldOf(n)!))).toEqual([false, true, false, true]);
    expect(checkValue(fieldOf("N8N_ALLOWED_PATHS")!, "a\nb")).toEqual({ ok: true, value: "a,b" });
    expect(checkValue(fieldOf("N8N_BASE_URL")!, "http://x.example.com")).toMatchObject({ ok: false });
  });
});

describe("saved from the site, used by the step runner", () => {
  const cfg = () => siteConfigFrom(process.env);
  const target = (t: string) => resolveTarget({ executor: "n8n", target: t }, cfg());

  it("saved wins over the server value; «امسح» gives the server value back", async () => {
    process.env.N8N_BASE_URL = "https://old.example.com";
    process.env.N8N_ALLOWED_PATHS = "old-flow";
    process.env.N8N_WEBHOOK_SECRET = "server-secret-123456";
    expect(cfg()).toMatchObject({ n8nBase: "https://old.example.com", n8nPaths: ["old-flow"] });
    await saveField("N8N_BASE_URL", "https://n8n.example.com", "u-owner");
    await saveField("N8N_ALLOWED_PATHS", "daily-ops\nSales", "u-owner");
    await saveField("N8N_WEBHOOK_SECRET", SECRET, "u-owner");
    expect(cfg()).toMatchObject({ n8nBase: "https://n8n.example.com", n8nPaths: ["daily-ops", "sales"], n8nSecret: SECRET });
    expect(target("daily-ops")).toMatchObject({ ok: true, url: "https://n8n.example.com/webhook/daily-ops" });
    expect(target("old-flow")).toMatchObject({ ok: false, why: expect.stringContaining("مش بقائمتك المسموحة") });
    await clearField("N8N_ALLOWED_PATHS", "u-owner");
    expect(cfg().n8nPaths).toEqual(["old-flow"]);
  });
  it("a bad value saves nothing; nothing at all means «n8n مش مربوط»", async () => {
    await expect(saveField("N8N_BASE_URL", "http://n8n.example.com", "u-owner")).rejects.toThrow(/https/);
    await expect(saveField("N8N_ALLOWED_PATHS", "a/b", "u-owner")).rejects.toThrow(/السطر 1/);
    await expect(saveField("N8N_WEBHOOK_SECRET", "short", "u-owner")).rejects.toThrow();
    expect(h.conn.size).toBe(0);
    expect(target("daily-ops")).toMatchObject({ ok: false, why: expect.stringContaining("الربط") });
  });
  it("the secret is sealed at rest, never shown back (not in the card view, not in the audit), and the plain list is audited by name only", async () => {
    await saveField("N8N_WEBHOOK_SECRET", SECRET, "u-owner");
    await saveField("N8N_API_KEY", "n8n-api-key-abcdef123456", "u-owner");
    await saveField("N8N_ALLOWED_PATHS", "daily-ops", "u-owner");
    const row = h.conn.get("N8N_WEBHOOK_SECRET")!;
    expect(row).toMatchObject({ secret: true, valuePlain: null });
    expect(String(row.valueEnc)).not.toContain(SECRET);
    expect(openSecret("N8N_WEBHOOK_SECRET", row.valueEnc as never)).toBe(SECRET);
    const view = JSON.stringify(await connectionsView());
    expect(view).not.toContain(SECRET);
    expect(view).not.toContain("n8n-api-key-abcdef123456");
    expect(JSON.stringify(h.audits)).not.toContain(SECRET);
    expect(h.audits.map((a) => (a.target as Row).id)).toEqual(["N8N_WEBHOOK_SECRET", "N8N_API_KEY", "N8N_ALLOWED_PATHS"]);
  });
});

describe("«اختبر الربط»: only n8n's health address, never a webhook", () => {
  const spy = () => {
    const calls: { url: string; method: string; headers: unknown }[] = [];
    const f = (async (u: unknown, init?: RequestInit) => (calls.push({ url: String(u), method: init?.method ?? "GET", headers: init?.headers }), new Response("{\"status\":\"ok\"}"))) as unknown as typeof fetch;
    return { f, calls };
  };
  it("says what is missing before it calls anyone", async () => {
    const s = spy();
    expect((await testRow("n8n", "u-owner", s.f)).message).toContain("عنوان n8n");
    process.env.N8N_BASE_URL = "https://n8n.example.com";
    expect((await testRow("n8n", "u-owner", s.f)).message).toContain("كلمة سر");
    expect(s.calls).toEqual([]);
  });
  it("one GET to /healthz, no secret sent, no webhook path touched; the answer counts the allowed names", async () => {
    process.env.N8N_BASE_URL = "https://n8n.example.com";
    process.env.N8N_WEBHOOK_SECRET = SECRET;
    process.env.N8N_ALLOWED_PATHS = "daily-ops,sales";
    const s = spy();
    const r = await testRow("n8n", "u-owner", s.f);
    expect(r.ok).toBe(true);
    expect(r.message).toContain("2");
    expect(s.calls).toEqual([{ url: "https://n8n.example.com/healthz", method: "GET", headers: undefined }]);
    expect(r.message).not.toContain(SECRET);
    expect(outbound).not.toHaveBeenCalled();
  });
  it("a refused, redirecting or silent n8n is said plainly", async () => {
    process.env.N8N_BASE_URL = "https://n8n.example.com";
    process.env.N8N_WEBHOOK_SECRET = SECRET;
    expect(await testRow("n8n", "u", (async () => new Response("", { status: 502 })) as unknown as typeof fetch)).toMatchObject({ ok: false });
    expect((await testRow("n8n", "u", (async () => new Response("", { status: 302, headers: { location: "https://evil.example.org" } })) as unknown as typeof fetch)).message).toContain("تحويل");
    expect((await testRow("n8n", "u", (async () => { throw new Error("x"); }) as unknown as typeof fetch)).message).toContain("n8n");
  });
});

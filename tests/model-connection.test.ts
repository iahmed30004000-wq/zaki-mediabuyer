/**
 * T6 · D153 — the two language models are entered on the «الربط» screen: addresses (the external one https + a public name only), plain model names, sealed keys, a price estimate.
 * Saved wins, then the server value. The privacy guard is NOT touched (checked here: internal-only agents and PRIVACY_MODE still keep the external model out). The test only READS
 * the model list: nothing is asked of a model, so nothing is sent. The global fetch is a trap.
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

import { AGENTS, providersFromEnv, routeFor } from "@/gateway/gateway";
import { checkValue, fieldOf, isSecretField, rowOf } from "@/core/connections";
import { checkExternalModelUrl, checkInternalModelUrl, checkModelName, checkUsdPer1k } from "@/core/model-values";
import { clearField, connectionsView, reloadOverlay, saveField } from "@/server/connections";
import { testRow } from "@/server/connection-tests";
import { openSecret } from "@/server/secrets";

const outbound = vi.fn(async () => {
  throw new Error("OUTBOUND CALL — nothing may leave in a test");
});
const saved = { ...process.env };
const NAMES = ["INTERNAL_MODEL_BASE_URL", "INTERNAL_MODEL_NAME", "INTERNAL_MODEL_KEY", "EXTERNAL_MODEL_BASE_URL", "EXTERNAL_MODEL_NAME", "EXTERNAL_MODEL_KEY", "EXTERNAL_MODEL_USD_PER_1K"];
const EXT_KEY = "ext-model-key-demo-1234567890";

beforeEach(() => {
  vi.stubGlobal("fetch", outbound);
  outbound.mockClear();
  h.conn.clear();
  h.audits.length = 0;
  process.env.SECRETS_MASTER_KEY = randomBytes(32).toString("base64");
  for (const n of NAMES) delete process.env[n];
  delete process.env.PRIVACY_MODE;
});
afterEach(async () => {
  vi.unstubAllGlobals();
  h.conn.clear();
  await reloadOverlay();
  process.env = { ...saved };
});

describe("what the owner may write", () => {
  it("internal address: http or https, a name or an address on his network, no login, no query; normalised", () => {
    expect(checkInternalModelUrl("http://ollama:11434/v1/")).toEqual({ ok: true, value: "http://ollama:11434/v1" });
    expect(checkInternalModelUrl("https://models.example.com/v1")).toEqual({ ok: true, value: "https://models.example.com/v1" });
    expect(checkInternalModelUrl("http://10.0.0.5:8000/v1").ok).toBe(true);
    for (const bad of ["ollama:11434", "ftp://x.example.com", "http://u:p@ollama/v1", "http://ollama/v1?key=1", "http://ollama/v1#x", "", "javascript:alert(1)"]) expect(checkInternalModelUrl(bad).ok, bad).toBe(false);
  });
  it("external address: https only, a public name (no IP, nothing internal), no login, no query", () => {
    expect(checkExternalModelUrl("https://api.example.com/v1/")).toEqual({ ok: true, value: "https://api.example.com/v1" });
    expect(checkExternalModelUrl("https://api.example.com:8443/v1").ok).toBe(true);
    for (const bad of ["http://api.example.com/v1", "https://10.0.0.5/v1", "https://127.0.0.1/v1", "https://localhost/v1", "https://ollama/v1", "https://db.internal/v1", "https://u:p@api.example.com/v1", "https://api.example.com/v1?k=1", "https://*.example.com"]) expect(checkExternalModelUrl(bad).ok, bad).toBe(false);
  });
  it("model name: a plain identifier; no spaces, no odd characters", () => {
    for (const ok of ["qwen3:4b-instruct-2507-q4_K_M", "vendor/model-name", "gpt-4o-mini", "deepseek-chat", "hf.co/org/model:Q4_K_M"]) expect(checkModelName(ok).ok, ok).toBe(true);
    for (const bad of ["", " ", "a b", "-x", ".x", "a//b", "a..b", "x;rm", "x$(y)", "x\ny", "ا", "a".repeat(129)]) expect(checkModelName(bad).ok, bad).toBe(false);
  });
  it("price per 1,000 tokens: a number above 0, at most 10", () => {
    expect(checkUsdPer1k("0.002")).toEqual({ ok: true, value: "0.002" });
    for (const bad of ["0", "-1", "11", "abc", "1e3", "0.0000001", "", "1,5"]) expect(checkUsdPer1k(bad).ok, bad).toBe(false);
  });
  it("two cards with their fields; the keys are sealed, the rest plain", () => {
    expect(rowOf("model_internal")!.fields.map((f) => f.name)).toEqual(["INTERNAL_MODEL_BASE_URL", "INTERNAL_MODEL_NAME", "INTERNAL_MODEL_KEY"]);
    expect(rowOf("model_external")!.fields.map((f) => f.name)).toEqual(["EXTERNAL_MODEL_BASE_URL", "EXTERNAL_MODEL_NAME", "EXTERNAL_MODEL_KEY", "EXTERNAL_MODEL_USD_PER_1K"]);
    expect(NAMES.map((n) => isSecretField(fieldOf(n)!))).toEqual([false, false, true, false, false, true, false]);
    expect(checkValue(fieldOf("EXTERNAL_MODEL_BASE_URL")!, "http://x.example.com/v1")).toMatchObject({ ok: false });
  });
});

describe("saved from the site, read by the gateway as before", () => {
  it("saved wins over the server value; «امسح» gives it back; the providers follow", async () => {
    process.env.INTERNAL_MODEL_BASE_URL = "http://old:11434/v1";
    expect(providersFromEnv().map((p) => p.baseUrl)).toEqual(["http://old:11434/v1"]);
    await expect(saveField("INTERNAL_MODEL_BASE_URL", "ftp://x", "u-owner")).rejects.toThrow();
    expect(h.conn.size).toBe(0);
    await saveField("INTERNAL_MODEL_BASE_URL", "http://ollama:11434/v1", "u-owner");
    await saveField("INTERNAL_MODEL_NAME", "qwen3:4b", "u-owner");
    expect(providersFromEnv()).toEqual([{ key: "internal", baseUrl: "http://ollama:11434/v1", apiKey: undefined, model: "qwen3:4b", internal: true }]);
    await clearField("INTERNAL_MODEL_BASE_URL", "u-owner");
    expect(providersFromEnv().map((p) => p.baseUrl)).toEqual(["http://old:11434/v1"]);
  });
  it("the keys are sealed at rest, never shown back, never audited; the plain values are audited by name only", async () => {
    await saveField("EXTERNAL_MODEL_BASE_URL", "https://api.example.com/v1", "u-owner");
    await saveField("EXTERNAL_MODEL_NAME", "vendor/model-name", "u-owner");
    await saveField("EXTERNAL_MODEL_KEY", EXT_KEY, "u-owner");
    await saveField("EXTERNAL_MODEL_USD_PER_1K", "0.01", "u-owner");
    const row = h.conn.get("EXTERNAL_MODEL_KEY")!;
    expect(row).toMatchObject({ secret: true, valuePlain: null });
    expect(String(row.valueEnc)).not.toContain(EXT_KEY);
    expect(openSecret("EXTERNAL_MODEL_KEY", row.valueEnc as never)).toBe(EXT_KEY);
    expect(JSON.stringify(await connectionsView())).not.toContain(EXT_KEY);
    expect(JSON.stringify(h.audits)).not.toContain(EXT_KEY);
    expect(process.env.EXTERNAL_MODEL_USD_PER_1K).toBe("0.01");
    expect(providersFromEnv().find((p) => p.key === "external")).toMatchObject({ baseUrl: "https://api.example.com/v1", model: "vendor/model-name", apiKey: EXT_KEY, internal: false });
  });
  it("the privacy guard is as it was: the agents that handle names stay internal, and internal-only keeps the external model out, whatever is saved", async () => {
    await saveField("INTERNAL_MODEL_BASE_URL", "http://ollama:11434/v1", "u-owner");
    await saveField("EXTERNAL_MODEL_BASE_URL", "https://api.example.com/v1", "u-owner");
    await saveField("EXTERNAL_MODEL_NAME", "vendor/model-name", "u-owner");
    await saveField("EXTERNAL_MODEL_KEY", EXT_KEY, "u-owner");
    const ps = providersFromEnv();
    expect(routeFor(AGENTS.H01!, ps, undefined).map((p) => p.key)).toEqual(["internal"]);
    expect(routeFor(AGENTS.M01!, ps, undefined).map((p) => p.key)).toEqual(["internal"]);
    expect(routeFor(AGENTS.M05!, ps, undefined).map((p) => p.key)).toEqual(["external", "internal"]);
    expect(routeFor(AGENTS.M05!, ps, "internal_only").map((p) => p.key)).toEqual(["internal"]);
  });
});

describe("«اختبر الربط»: reads the list of models, asks nothing", () => {
  const spy = (body: unknown = { data: [{ id: "qwen3:4b" }, { id: "other" }] }, status = 200) => {
    const calls: { url: string; method: string; auth: string | null; body: unknown }[] = [];
    const f = (async (u: unknown, init?: RequestInit) => {
      calls.push({ url: String(u), method: init?.method ?? "GET", auth: new Headers(init?.headers).get("authorization"), body: init?.body });
      return new Response(JSON.stringify(body), { status });
    }) as unknown as typeof fetch;
    return { f, calls };
  };
  it("internal: one GET /models, the name is on the list; no key means no header; nothing is posted", async () => {
    process.env.INTERNAL_MODEL_BASE_URL = "http://ollama:11434/v1";
    process.env.INTERNAL_MODEL_NAME = "qwen3:4b";
    const s = spy();
    const r = await testRow("model_internal", "u-owner", s.f);
    expect(r.ok).toBe(true);
    expect(s.calls).toEqual([{ url: "http://ollama:11434/v1/models", method: "GET", auth: null, body: undefined }]);
    expect(outbound).not.toHaveBeenCalled();
  });
  it("external: says what is missing first; then one GET with the key in the header only, never in the sentence", async () => {
    const s = spy();
    expect((await testRow("model_external", "u", s.f)).message).toContain("عنوان");
    process.env.EXTERNAL_MODEL_BASE_URL = "https://api.example.com/v1";
    expect((await testRow("model_external", "u", s.f)).message).toContain("مفتاح");
    process.env.EXTERNAL_MODEL_KEY = EXT_KEY;
    expect((await testRow("model_external", "u", s.f)).message).toContain("اسم");
    process.env.EXTERNAL_MODEL_NAME = "other";
    expect(s.calls).toEqual([]);
    const r = await testRow("model_external", "u", s.f);
    expect(r.ok).toBe(true);
    expect(s.calls).toEqual([{ url: "https://api.example.com/v1/models", method: "GET", auth: `Bearer ${EXT_KEY}`, body: undefined }]);
    expect(r.message).not.toContain(EXT_KEY);
  });
  it("a name that is not on the list, an empty list, a refusal and a silent server are each said plainly", async () => {
    process.env.INTERNAL_MODEL_BASE_URL = "http://ollama:11434/v1";
    process.env.INTERNAL_MODEL_NAME = "missing-one";
    expect((await testRow("model_internal", "u", spy().f)).message).toContain("مش بقائمة");
    delete process.env.INTERNAL_MODEL_NAME;
    expect((await testRow("model_internal", "u", spy({ data: [] }).f)).message).toContain("v1");
    expect((await testRow("model_internal", "u", spy({}, 401).f)).ok).toBe(false);
    expect((await testRow("model_internal", "u", (async () => { throw new Error("x"); }) as unknown as typeof fetch)).message).toContain("النموذج الداخلي");
  });
});

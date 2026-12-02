/**
 * T5 · D148 — the web addresses the site may read from are written by the owner in «الإعدادات ← الربط ← الويب»: strict validation, saved in the database,
 * read by the same code as always (the overlay puts the saved value over `STEP_HTTP_ALLOW`), and a host that is not on the list is refused in step execution.
 * No outbound call: the global fetch is a trap.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ conn: new Map<string, Row>(), audits: [] as Row[], dbDown: false }));

vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  const fake = makeFakeDb();
  return {
    db: {
      ...fake,
      connectionSetting: {
        findMany: async (a?: { where?: { name?: { in?: string[] } } }) => {
          if (h.dbDown) throw new Error("down");
          const names = a?.where?.name?.in;
          return [...h.conn.values()].filter((r) => !names || names.includes(String(r.name)));
        },
        upsert: async ({ where, create, update }: { where: { name: string }; create: Row; update: Row }) => void h.conn.set(where.name, { ...(h.conn.get(where.name) ?? create), ...update }),
        deleteMany: async ({ where }: { where: { name: string } }) => void h.conn.delete(where.name),
      },
    },
  };
});
vi.mock("@/server/audit", () => ({ audit: async (actor: Row, action: string, target: Row, change: Row) => void h.audits.push({ actor, action, target, change }) }));
vi.mock("@/server/notify", () => ({ createNotification: async () => ({ created: true, id: "n" }) }));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: async () => ({ demo: false, totals: { current: {}, prev: {}, avg7: {} }, products: [] }) }));

import { checkHost, checkHostList, MAX_WEB_HOSTS } from "@/core/web-hosts";
import { checkValue, fieldOf, rowOf } from "@/core/connections";
import { resolveTarget, siteConfigFrom } from "@/core/step-exec";
import { clearField, reloadOverlay, saveField } from "@/server/connections";
import { ADAPTERS } from "@/server/piece-adapters";
import { tryJob } from "@/server/try-run";

const outbound = vi.fn(async () => {
  throw new Error("OUTBOUND CALL — nothing may leave in a test");
});
const saved = { ...process.env };

beforeEach(() => {
  vi.stubGlobal("fetch", outbound);
  outbound.mockClear();
  h.conn.clear();
  h.audits.length = 0;
  h.dbDown = false;
  delete process.env.STEP_HTTP_ALLOW;
});
afterEach(async () => {
  vi.unstubAllGlobals();
  // give the overlay back what it covered, then the environment as it was
  h.conn.clear();
  await reloadOverlay();
  process.env = { ...saved };
});

describe("what the owner may write", () => {
  it("exact hosts only: https (or none), no star, no IP, nothing internal, no path or port", () => {
    expect(checkHost("api.example.com")).toEqual({ ok: true, host: "api.example.com" });
    expect(checkHost("  HTTPS://Api.Example.com/ ")).toEqual({ ok: true, host: "api.example.com" });
    for (const bad of ["http://api.example.com", "*.example.com", "*", "api.*.com", "127.0.0.1", "10.0.0.5", "8.8.8.8", "[::1]", "2130706433", "0x7f.0.0.1", "localhost", "db.internal", "printer.local", "x.localhost", "intranet", "example", "api.example.com/path", "api.example.com:8443", "user@api.example.com", "api.example.com?x=1", "a b.com", "-bad.example.com", "exa mple.com", "ex_ample.com", "مثال.com", "169.254.169.254", "metadata.google.internal"]) {
      expect(checkHost(bad).ok, bad).toBe(false);
    }
  });
  it("a list: lines, commas or spaces; duplicates dropped; empty and too long refused; the error says which line, never the text", () => {
    expect(checkHostList("api.example.com\nfeeds.example.org, api.example.com  other.example.net")).toEqual({ ok: true, hosts: ["api.example.com", "feeds.example.org", "other.example.net"] });
    expect(checkHostList("  \n ").ok).toBe(false);
    const r = checkHostList("api.example.com\n*.example.org");
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("السطر 2") });
    const many = Array.from({ length: MAX_WEB_HOSTS + 1 }, (_, i) => `h${i}.example.com`).join("\n");
    expect(checkHostList(many).ok).toBe(false);
  });
  it("is a field of the «الويب» card, checked by the same function the save uses, and the value comes back as one clean line", () => {
    const f = fieldOf("STEP_HTTP_ALLOW")!;
    expect(rowOf("web")!.fields).toContain(f);
    expect(f.kind).toBe("hosts");
    expect(checkValue(f, "api.example.com\nfeeds.example.org")).toEqual({ ok: true, value: "api.example.com,feeds.example.org" });
    expect(checkValue(f, "*.example.com")).toMatchObject({ ok: false });
    expect(checkValue(f, 5)).toMatchObject({ ok: false });
  });
});

describe("saved from the site, used by the step runner", () => {
  const cfg = () => siteConfigFrom(process.env);
  const target = (u: string) => resolveTarget({ executor: "http", target: u }, cfg());

  it("nothing saved and nothing in the server: no host is allowed, so every address is refused", () => {
    expect(cfg().httpHosts).toEqual([]);
    expect(target("https://api.example.com/x")).toMatchObject({ ok: false, why: expect.stringContaining("مش بقائمتك المسموحة") });
  });

  it("a refused value saves nothing; a good one is stored as plain text (not a secret), audited by name, and the list applies at once", async () => {
    await expect(saveField("STEP_HTTP_ALLOW", "*.example.com", "u-owner")).rejects.toThrow(/النجمة/);
    await expect(saveField("STEP_HTTP_ALLOW", "http://api.example.com", "u-owner")).rejects.toThrow(/https/);
    expect(h.conn.size).toBe(0);
    await saveField("STEP_HTTP_ALLOW", "api.example.com\nfeeds.example.org", "u-owner");
    expect(h.conn.get("STEP_HTTP_ALLOW")).toMatchObject({ secret: false, valuePlain: "api.example.com,feeds.example.org" });
    expect(h.audits[0]).toMatchObject({ action: "connection.save", target: { id: "STEP_HTTP_ALLOW" } });
    expect(process.env.STEP_HTTP_ALLOW).toBe("api.example.com,feeds.example.org");
    expect(target("https://api.example.com/prices")).toMatchObject({ ok: true, host: "api.example.com" });
    // exact: a sub-site, a lookalike and another site are not the listed one
    for (const u of ["https://evil.api.example.com/x", "https://api.example.com.evil.org/x", "https://example.com/x", "http://api.example.com/x", "https://127.0.0.1/x", "https://localhost/x"]) expect(target(u), u).toMatchObject({ ok: false });
  });

  it("«امسح» gives the server's value back (the fallback), and with none the list is empty again", async () => {
    process.env.STEP_HTTP_ALLOW = "legacy.example.com";
    await saveField("STEP_HTTP_ALLOW", "api.example.com", "u-owner");
    expect(cfg().httpHosts).toEqual(["api.example.com"]);
    expect(target("https://legacy.example.com/x").ok).toBe(false);
    await clearField("STEP_HTTP_ALLOW", "u-owner");
    expect(cfg().httpHosts).toEqual(["legacy.example.com"]);
  });

  it("a host not on the list is refused when the step runs: no call leaves, no matter what the registered address says", async () => {
    await saveField("STEP_HTTP_ALLOW", "api.example.com", "u-owner");
    const { db: real } = await import("@/server/db");
    await (real as unknown as { systemObject: { create: (a: unknown) => Promise<unknown> } }).systemObject.create({ data: { system: "web", capability: "read", label: "برّا", ref: "https://other.example.org/x", active: true } });
    await (real as unknown as { systemObject: { create: (a: unknown) => Promise<unknown> } }).systemObject.create({ data: { system: "web", capability: "read", label: "جوّا", ref: "https://api.example.com/x", active: true } });
    const fetchImpl = vi.fn(async () => new Response("[]"));
    const ctx = (what: string) => ({ workflow: "j", workflowId: "w", workflowName: "j", runRef: "r", node: { id: "a", type: "step", label: "اقرا", slots: { sys: "web", what } } as never, prev: null, bag: {}, now: new Date("2026-12-02T10:00:00Z"), deps: { fetch: fetchImpl as unknown as typeof fetch, resolve: async () => ["93.184.216.34"], cfg: siteConfigFrom(process.env) } });
    expect(await ADAPTERS.read!.run(ctx("برّا") as never)).toMatchObject({ ok: false, error: expect.stringContaining("مش بقائمتك المسموحة") });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await ADAPTERS.read!.run(ctx("جوّا") as never)).toMatchObject({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(outbound).not.toHaveBeenCalled();
  });
});

describe("the «جرّب» of a job reads the same list", () => {
  it("a read from a listed site is really done; a read from an unlisted one is refused and the try does not pass — nothing but the listed GET leaves", async () => {
    await saveField("STEP_HTTP_ALLOW", "api.example.com", "u-owner");
    const { db: real } = (await import("@/server/db")) as unknown as { db: Record<string, { create: (a: unknown) => Promise<unknown> }> };
    await real.actor!.create({ data: { key: "claude", name: "Claude الرئيسي", kind: "agent", thinks: true } });
    await real.systemObject!.create({ data: { system: "web", capability: "read", label: "جوّا", ref: "https://api.example.com/x", active: true } });
    await real.systemObject!.create({ data: { system: "web", capability: "read", label: "برّا", ref: "https://other.example.org/x", active: true } });
    const node = (id: string, what: string) => ({ id, type: "step", label: `اقرا ${what} من الويب`, permission: "green", executor: "system", assignee: "site", piece: "read", slots: { sys: "web", what } });
    const nodes = [{ id: "start", type: "trigger", label: "بداية" }, node("a", "جوّا"), node("b", "برّا")];
    await real.workflow!.create({ data: { key: "j-web", name: "مهمة", graph: { nodes, edges: [{ from: "start", to: "a" }, { from: "a", to: "b" }] }, assigneeKey: "claude" } });
    const fetches: { url: string; method: string }[] = [];
    const deps = {
      exec: {
        cfg: siteConfigFrom(process.env),
        now: () => new Date("2026-12-02T10:00:00Z"),
        resolve: async () => ["93.184.216.34"],
        fetch: (async (u: unknown, init?: RequestInit) => (fetches.push({ url: String(u), method: init?.method ?? "GET" }), new Response("[]"))) as unknown as typeof fetch,
      },
      adapters: ADAPTERS,
    };
    const r = await tryJob("j-web", { type: "user", id: "u-owner" }, deps as never);
    expect(r.steps.map((s) => [s.id, s.kind])).toEqual([["a", "read"], ["b", "failed"]]);
    expect(r.steps[1]!.note).toContain("مش بقائمتك المسموحة");
    expect(r.ok).toBe(false);
    expect(fetches).toEqual([{ url: "https://api.example.com/x", method: "GET" }]);
    expect(outbound).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ actors: new Map<string, Record<string, unknown>>(), systems: new Map<string, Record<string, unknown>>(), audits: [] as unknown[] }));
vi.mock("@/server/db", () => ({
  db: {
    actor: { findUnique: async ({ where }: { where: { key: string } }) => h.actors.get(where.key) ?? null, update: async ({ where, data }: { where: { key: string }; data: object }) => h.actors.set(where.key, { ...h.actors.get(where.key), ...data }) },
    systemRow: { findUnique: async ({ where }: { where: { key: string } }) => h.systems.get(where.key) ?? null, update: async ({ where, data }: { where: { key: string }; data: object }) => h.systems.set(where.key, { ...h.systems.get(where.key), ...data }) },
    auditLog: { create: async ({ data }: { data: unknown }) => h.audits.push(data) },
  },
}));

import { parseAppearance, saveAppearance } from "@/server/world-appearance";

const IMG = "/api/world/files/0123456789abcdef.png";
const PRESET = "/world/chars/zaki.webp";

describe("parseAppearance", () => {
  it("takes a desk with a picture and a logo", () => {
    expect(parseAppearance({ kind: "desk", key: "agent-1", avatarUrl: IMG, logoUrl: PRESET })).toEqual({ ok: true, value: { kind: "desk", key: "agent-1", avatarUrl: IMG, logoUrl: PRESET } });
  });
  it("null clears", () => {
    expect(parseAppearance({ kind: "desk", key: "a", avatarUrl: null })).toEqual({ ok: true, value: { kind: "desk", key: "a", avatarUrl: null } });
    expect(parseAppearance({ kind: "system", key: "meta", logoUrl: null })).toEqual({ ok: true, value: { kind: "system", key: "meta", logoUrl: null } });
  });
  it("a room has a logo only", () => {
    expect(parseAppearance({ kind: "system", key: "meta", logoUrl: IMG }).ok).toBe(true);
    expect(parseAppearance({ kind: "system", key: "meta", avatarUrl: IMG }).ok).toBe(false);
  });
  it("only the site's own addresses", () => {
    for (const bad of ["https://evil.example/a.png", "//evil.example/a.png", "javascript:alert(1)", "/api/world/files/../x.png", "/api/world/files/a.jpg", "/world/chars/a.png", "data:image/png;base64,AAAA", "", 5]) expect(parseAppearance({ kind: "desk", key: "a", logoUrl: bad }).ok, String(bad)).toBe(false);
  });
  it("bad shapes", () => {
    for (const bad of [null, "x", [], {}, { kind: "room", key: "a", logoUrl: null }, { kind: "desk", key: "", logoUrl: null }, { kind: "desk", key: "a b", logoUrl: null }, { kind: "desk", key: "a" }, { kind: "desk", key: "a", logoUrl: null, extra: 1 }]) {
      const r = parseAppearance(bad);
      expect(r.ok, JSON.stringify(bad)).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[؀-ۿ]/);
    }
  });
});

describe("saveAppearance", () => {
  beforeEach(() => {
    h.actors.clear();
    h.systems.clear();
    h.audits.length = 0;
    h.actors.set("agent-1", { key: "agent-1", avatarUrl: null, logoUrl: null });
    h.systems.set("meta", { key: "meta", logoUrl: null });
  });
  it("writes a desk and logs it", async () => {
    expect(await saveAppearance({ kind: "desk", key: "agent-1", avatarUrl: IMG }, "u1")).toEqual({ ok: true });
    expect(h.actors.get("agent-1")).toMatchObject({ avatarUrl: IMG, logoUrl: null });
    expect(h.audits).toHaveLength(1);
    expect(h.audits[0]).toMatchObject({ actorType: "user", actorId: "u1", action: "world.appearance", targetType: "actor", targetId: "agent-1" });
  });
  it("writes a room's logo and clears it", async () => {
    expect(await saveAppearance({ kind: "system", key: "meta", logoUrl: IMG })).toEqual({ ok: true });
    expect(h.systems.get("meta")).toMatchObject({ logoUrl: IMG });
    expect(await saveAppearance({ kind: "system", key: "meta", logoUrl: null })).toEqual({ ok: true });
    expect(h.systems.get("meta")).toMatchObject({ logoUrl: null });
  });
  it("404 when the row is not there, 400 when the body is wrong, and nothing is written", async () => {
    expect(await saveAppearance({ kind: "desk", key: "nobody", logoUrl: IMG })).toMatchObject({ ok: false, status: 404 });
    expect(await saveAppearance({ kind: "system", key: "nowhere", logoUrl: IMG })).toMatchObject({ ok: false, status: 404 });
    expect(await saveAppearance({ kind: "desk", key: "agent-1", logoUrl: "https://x.example/a.png" })).toMatchObject({ ok: false, status: 400 });
    expect(h.audits).toHaveLength(0);
    expect(h.actors.get("agent-1")).toMatchObject({ logoUrl: null });
  });
});

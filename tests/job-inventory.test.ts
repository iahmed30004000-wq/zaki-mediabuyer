/** T4 · D146 — the inventory: for every step who carries it out and whether the site does it itself, from the very plan a real run uses. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { executesOf, inventoryOf, jobLine } from "@/core/job-inventory";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));

import { loadInventory } from "@/server/job-inventory";

const node = (id: string, label: string, extra: Record<string, unknown> = {}) => ({ id, type: "step", label, permission: "green", executor: "system", assignee: "site", ...extra });
const graphOf = (nodes: Record<string, unknown>[]) => {
  const all = [{ id: "start", type: "trigger", label: "بداية" }, ...nodes];
  return { nodes: all, edges: all.slice(1).map((n, i) => ({ from: all[i]!.id, to: (n as { id: string }).id })) };
};

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  delete process.env.OMS_BASE_URL;
  delete process.env.OMS_TOKEN;
  delete process.env.TELEGRAM_BOT_TOKEN;
  await h.db.actor.create({ data: { key: "claude", name: "Claude الرئيسي", kind: "agent", thinks: true } });
  await h.db.actor.create({ data: { key: "muse", name: "ميوز", kind: "agent" } });
  const add = (key: string, nodes: Record<string, unknown>[], extra: Record<string, unknown> = {}) => h.db.workflow.create({ data: { key, name: `مهمة ${key}`, graph: graphOf(nodes), assigneeKey: "claude", ...extra } });
  await add("site-only", [node("a", "احسب الصرف", { piece: "calc", slots: { metric: "spend" } }), node("b", "نبّهني", { piece: "notify", slots: { how: "برنّة" } })], { number: 1 });
  await add("mixed", [node("a", "احسب", { piece: "calc", slots: { metric: "spend" } }), node("b", "ابعت رسالة", { piece: "write", slots: { kind: "رسالة" }, executor: "agent", assignee: "muse" })], { number: 2, mode: "executor" });
  await add("needs-key", [node("a", "اقرا طلبات اليوم", { piece: "read", slots: { sys: "orders", what: "طلبات اليوم" } })], { number: 3 });
  await add("old-steps", [{ id: "a", type: "step", label: "فتح مدير الإعلانات وقراءة الأرقام", executor: "claude_mcp", permission: "green" }], { number: 4 });
  await add("none", [], { number: 5 });
  await add("sketch", [{ id: "a", type: "step", label: "ناقص: شو بيصير هون", executor: "claude_mcp", permission: "green" }], { number: 6 });
});

describe("who carries out each step", () => {
  it("the site, Claude, Muse, a person and the owner's yes are told apart — and whether the site does it itself", async () => {
    const inv = await loadInventory();
    const by = (k: string) => inv.find((j) => j.key === k)!;
    expect(by("site-only")).toMatchObject({ executes: "site", mode: "viewer" });
    expect(by("site-only").steps.map((s) => [s.how, s.fromSite])).toEqual([["site_read", true], ["site_write", true]]);
    expect(by("mixed")).toMatchObject({ executes: "mixed", mode: "executor" });
    expect(by("mixed").steps.map((s) => [s.doer, s.fromSite])).toEqual([["site", true], ["muse", false]]);
    expect(by("mixed").steps[1]!.doerName).toBe("ميوز");
    expect(by("mixed").line).toContain("1 من 2 بينفّذها الموقع");
    expect(by("mixed").line).toContain("«منفّذ»");
  });
  it("a step the site would run but has no key for says what is missing, and a job of old steps is displayed only", async () => {
    const inv = await loadInventory();
    const key = inv.find((j) => j.key === "needs-key")!;
    expect(key.steps[0]!.missing).toContain("ناقص مفتاح: مفتاح نظام الطلبات — حطّه من الربط ← الـOMS");
    expect(key.line).toContain("ناقص");
    const old = inv.find((j) => j.key === "old-steps")!;
    expect(old.executes).toBe("agent");
    expect(old.steps[0]).toMatchObject({ fromSite: false, doer: "claude" });
    expect(inv.find((j) => j.key === "none")).toMatchObject({ executes: "no_steps" });
    expect(inv.find((j) => j.key === "none")!.line).toContain("بتنعرض بس");
    expect(inv.find((j) => j.key === "sketch")).toMatchObject({ draft: true });
    expect(inv.find((j) => j.key === "sketch")!.line).toContain("مسوّدة");
  });
  it("pure: the one-line summaries and the classification", () => {
    expect(executesOf([])).toBe("no_steps");
    expect(jobLine("agent", [], "viewer", false)).toContain("الوكيل بينفّذها");
    expect(inventoryOf([], (k) => k)).toEqual([]);
  });
  it("reads nothing but the jobs: no write, no call out", async () => {
    const before = JSON.stringify((h.db.workflow as unknown as { rows: unknown[] }).rows);
    await loadInventory();
    expect(JSON.stringify((h.db.workflow as unknown as { rows: unknown[] }).rows)).toBe(before);
    for (const t of ["workflowRun", "handoff", "notification", "approval"] as const) expect((h.db[t] as unknown as { rows: unknown[] }).rows).toHaveLength(0);
  });
});

/** B7d · the replacement group: a template the owner types, checked in code; always created PAUSED; a template that is not verified is a trial that never reaches Meta. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildReplacement, copyGap, copyOf, groupCopySchema, payloadOfText, textOfPayload, type GroupCopy } from "@/core/group-replace";
import type { GroupDecision, GroupFacts } from "@/core/group-rules";
import type { NightDecision } from "@/core/rulebook";

const READY: GroupCopy = { enabled: true, verified: true, endpoint: "/{id}/copies", statusField: "status_option", idField: null, payload: { deep_copy: true } };

describe("the template", () => {
  it("is off, unverified and empty until the owner types it", () => {
    expect(copyOf(null)).toEqual({ enabled: false, verified: false, endpoint: null, statusField: null, idField: null, payload: {} });
    expect(copyGap(copyOf(null))).toMatch(/مطفية/);
  });
  it("reads safely: only `true` switches on, a bad endpoint or field falls back to «not typed»", () => {
    expect(copyOf({ enabled: "yes", verified: 1 })).toMatchObject({ enabled: false, verified: false });
    for (const bad of ["https://evil.example.com/{id}/x", "/x/y", "/{id}/{id}/x", "/{id}", "/{id}/a b", "../{id}/x", `/{id}/${"a".repeat(50)}`, 5, null]) expect(copyOf({ endpoint: bad }).endpoint, String(bad)).toBeNull();
    expect(copyOf({ endpoint: "/{id}/copies" }).endpoint).toBe("/{id}/copies");
    expect(copyOf({ endpoint: "/{id}/a/b" }).endpoint).toBe("/{id}/a/b");
    expect(copyOf({ statusField: "bad field!" }).statusField).toBeNull();
    expect(copyOf({ statusField: "effective_status" }).statusField).toBeNull();
    expect(copyOf({ statusField: "status" }).statusField).toBe("status");
    expect(copyOf({ payload: { ok: 1, "bad key": 2, nested: { a: 1 }, long: "x".repeat(201), t: true } }).payload).toEqual({ ok: 1, t: true });
  });
  it("says in words what is missing", () => {
    expect(copyGap({ ...READY, endpoint: null })).toMatch(/نقطة/);
    expect(copyGap({ ...READY, statusField: null })).toMatch(/حقل الحالة/);
    expect(copyGap({ ...READY, payload: { effective_status: "ACTIVE" } })).toMatch(/غير موقوفة/);
    expect(copyGap({ ...READY, payload: { other_status: "paused" } })).toBeNull();
    expect(copyGap(READY)).toBeNull();
  });
});

describe("the replacement", () => {
  it("is a create item with the source's id in the path, the status field forced to PAUSED, no budget of its own", () => {
    const r = buildReplacement({ sourceId: "123456", sourceName: "BROAD_1" }, READY);
    expect(r).toMatchObject({ ok: true, trial: false });
    if (!r.ok) return;
    expect(r.item).toMatchObject({ op: "create", objectType: "adset", objectId: "{{ref:group_new_123456}}", after: { endpoint: "/123456/copies", payload: { deep_copy: true, status_option: "PAUSED" }, ref: "group_new_123456", status: "PAUSED", name: "BROAD_1 (بديلة)" } });
    expect((r.item.after as { dailyBudget?: number }).dailyBudget).toBeUndefined();
  });
  it("PAUSED wins over whatever the template carried for the status field", () => {
    const r = buildReplacement({ sourceId: "1", sourceName: "x" }, { ...READY, payload: { status_option: "ACTIVE", deep_copy: true } });
    expect(r.ok && (r.item.after.payload as Record<string, unknown>).status_option).toBe("PAUSED");
  });
  it("an unverified template is a trial; a template with a gap plans nothing", () => {
    expect(buildReplacement({ sourceId: "1", sourceName: "x" }, { ...READY, verified: false })).toMatchObject({ ok: true, trial: true });
    expect(buildReplacement({ sourceId: "1", sourceName: "x" }, { ...READY, enabled: false })).toMatchObject({ ok: false });
    expect(buildReplacement({ sourceId: "1", sourceName: "x" }, { ...READY, endpoint: null })).toMatchObject({ ok: false });
  });
  it("the source id goes into the path encoded, so it cannot add a path of its own", () => {
    // an id that is not digits is not an ad group's id: nothing is built from it
    expect(buildReplacement({ sourceId: "1/../2", sourceName: "x" }, READY)).toMatchObject({ ok: false });
    expect(buildReplacement({ sourceId: "12 ", sourceName: "x" }, READY)).toMatchObject({ ok: false });
  });
  it("each source gets its own ref; the item reads the status only and the new id from idField", () => {
    const a = buildReplacement({ sourceId: "11", sourceName: "x" }, { ...READY, idField: "copied_adset_id" });
    const b = buildReplacement({ sourceId: "22", sourceName: "x" }, READY);
    expect(a.ok && b.ok && a.item.after.ref !== b.item.after.ref).toBe(true);
    expect(a.ok && a.item.after).toMatchObject({ idField: "copied_adset_id", expect: { type: "adset", statusOnly: true } });
  });
});

describe("the text of the fields", () => {
  it("name=value lines keep true/false and numbers; a bad line, a repeat or too many are refused in words", () => {
    expect(payloadOfText("deep_copy=true\ncount=3\nname=abc\n\n")).toEqual({ ok: true, payload: { deep_copy: true, count: 3, name: "abc" } });
    expect(payloadOfText("no equals sign")).toMatchObject({ ok: false });
    expect(payloadOfText("a=1\na=2")).toMatchObject({ ok: false, reason: expect.stringContaining("مكرر") });
    expect(payloadOfText(Array.from({ length: 21 }, (_, i) => `f${i}=1`).join("\n"))).toMatchObject({ ok: false });
    expect(payloadOfText("")).toEqual({ ok: true, payload: {} });
    const p = { deep_copy: true, count: 3, name: "abc" };
    expect(payloadOfText(textOfPayload(p))).toEqual({ ok: true, payload: p });
  });
  it("the door takes what the reader understands and refuses the rest", () => {
    expect(groupCopySchema.safeParse(null).success).toBe(true);
    expect(groupCopySchema.safeParse({ enabled: true, verified: false, endpoint: "/{id}/copies", statusField: "status_option", payload: { a: 1 } }).success).toBe(true);
    for (const bad of [{ endpoint: "/x/y" }, { endpoint: "https://a.b/{id}/c" }, { statusField: "bad field" }, { surprise: 1 }, { payload: { "bad key": 1 } }, { enabled: "yes" }]) expect(groupCopySchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});

// ───────── the press: the replacement goes through the change service, as a trial until verified ─────────
const s = vi.hoisted(() => ({
  plan: { gate: null as string | null, rows: [] as unknown[], held: [] as unknown[], off: 0 },
  acted: [] as NightDecision[],
  proposals: [] as Record<string, unknown>[],
  runs: [] as Record<string, unknown>[],
  copy: null as unknown,
  copied: [] as string[],
  frozen: [] as string[],
  windows: [] as string[],
}));
vi.mock("@/server/group-plan", () => ({ planGroups: async () => s.plan }));
vi.mock("@/jobs/night-round", () => ({ actOnDecisions: async (d: NightDecision[]) => ((s.acted = d), { changes: 0, skipped: 0, requests: d.length, alarms: 0 }) }));
vi.mock("@/server/changes", () => ({ propose: async (p: Record<string, unknown>) => (s.proposals.push(p), { id: `cs${s.proposals.length}`, state: "pending_approval" }) }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k === "group.copy" ? s.copy : null) }));
vi.mock("@/server/db", () => ({
  db: {
    freeze: { findFirst: async (a: { where: { targetId: string } }) => (s.frozen.includes(a.where.targetId) ? { id: "f1" } : null) },
    ruleRun: {
      findMany: async (a: { where: { rule: string | { in: string[] }; targetId: { in: string[] }; OR?: { action: string }[] } }) => ((a.where.rule === "group_replace" && (s.windows = a.where.OR?.map((o) => o.action) ?? [])), a.where.rule === "group_replace" ? s.copied.filter((t) => a.where.targetId.in.includes(t)).map((targetId) => ({ targetId })) : []),
      create: async ({ data }: { data: Record<string, unknown> }) => void s.runs.push(data),
    },
  },
}));
import { runGroups } from "@/jobs/group-run";

const NOW = new Date("2026-12-16T12:00:00Z");
const facts: GroupFacts = { costPerOrder: 5, orders: 20, spendUsd: 100, budget: 80, preRaiseBudget: null, daysSinceChange: 5 };
const stop: GroupDecision = { action: "stop_replace", why: "فوق $4.00", replacement: { budget: 80, sameProduct: true, samePage: true, startsPaused: true } };
const row = (id: string) => ({ adSetId: id, accountMetaId: "act_1", liveSetsInCampaign: 2, name: `مجموعة ${id}`, country: "SY", productCode: "KAMA", facts, decision: stop });

beforeEach(() => Object.assign(s, { plan: { gate: null, rows: [row("101")], held: [], off: 0 }, acted: [], proposals: [], runs: [], copy: null, copied: [], frozen: [] }));

describe("runGroups · the replacement", () => {
  it("with no template nothing is planned and the answer says why", async () => {
    const r = await runGroups(NOW);
    expect(s.proposals).toEqual([]);
    expect(r).toMatchObject({ replaced: 0, replaceNote: expect.stringMatching(/مطفية/) });
  });
  it("an unverified template is a TRIAL: one create change, forceDryRun, the item PAUSED, kind new_ad", async () => {
    s.copy = { ...READY, verified: false };
    const r = await runGroups(NOW);
    expect(r).toMatchObject({ replaced: 1, replacedTrial: 1 });
    expect(s.proposals[0]).toMatchObject({ sourceRef: "group_replace", kind: "new_ad", forceDryRun: true, accountMetaId: "act_1" });
    expect((s.proposals[0]!.items as { op: string; after: { payload: Record<string, unknown> } }[])[0]).toMatchObject({ op: "create", after: { endpoint: "/101/copies", payload: { status_option: "PAUSED" } } });
    expect(s.runs[0]).toMatchObject({ rule: "group_replace", targetId: "101", action: "replace_trial" });
    expect(String(s.proposals[0]!.sentence)).toMatch(/تجربة بلا إرسال/);
  });
  it("a verified template is a real proposal (not forced to a trial), still PAUSED", async () => {
    s.copy = READY;
    const r = await runGroups(NOW);
    expect(r).toMatchObject({ replaced: 1, replacedTrial: 0 });
    expect(s.proposals[0]).toMatchObject({ forceDryRun: false });
  });
  it("one replacement per group per cooldown; at most 10 per press", async () => {
    s.copy = READY;
    s.copied = ["101"];
    expect(await runGroups(NOW)).toMatchObject({ replaced: 0, skipped: 1 });
    s.copied = [];
    s.plan.rows = Array.from({ length: 13 }, (_, i) => row(`${200 + i}`));
    const r = await runGroups(NOW);
    expect(r).toMatchObject({ replaced: 10 });
    expect(r.left).toBeGreaterThanOrEqual(3);
  });
  it("an unverified template looks back for trials too; a verified one only for real replacements", async () => {
    s.copy = { ...READY, verified: false };
    await runGroups(NOW);
    expect(s.windows).toEqual(["replace", "replace_trial"]);
    s.copy = READY;
    await runGroups(NOW);
    expect(s.windows).toEqual(["replace"]);
  });
  it("a frozen account's group gets no replacement; the others still do", async () => {
    s.copy = READY;
    s.frozen = ["act_1"];
    s.plan.rows = [row("101"), { ...row("102"), accountMetaId: "act_2" }];
    const r = await runGroups(NOW);
    expect(r).toMatchObject({ replaced: 1, skipped: 1 });
    expect((s.proposals[0]!.items as { after: { endpoint: string } }[])[0]!.after.endpoint).toBe("/102/copies");
  });
  it("a real replacement is not blocked by an earlier trial (the trial row is its own action)", async () => {
    s.copy = READY;
    s.copied = [];
    await runGroups(NOW);
    expect(s.runs[0]).toMatchObject({ action: "replace" });
  });
  it("a raise or a revert never plans a replacement", async () => {
    s.copy = READY;
    s.plan.rows = [{ ...row("101"), decision: { action: "raise", why: "x", from: 80, to: 100 } }];
    await runGroups(NOW);
    expect(s.proposals.every((p) => p.sourceRef !== "group_replace")).toBe(true);
  });
  it("the stop request still goes the night round's way", async () => {
    s.copy = READY;
    await runGroups(NOW);
    expect(s.acted.map((d) => d.rule)).toEqual(["group_stop"]);
  });
});

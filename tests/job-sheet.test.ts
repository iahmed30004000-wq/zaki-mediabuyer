/**
 * THE TASK SHEET, stage 1 (T10 · D169): the optional fields on the steps of a drawing and on the job (`rules`, `expectedMin`). Old drawings stay valid and untouched, the fingerprint of the T8 chains does not move,
 * the minutes are added up by code (a step that says nothing is never zero), no customer detail or key goes into a sheet, and a step made again from its piece keeps its sheet.
 */
import { describe, expect, it, vi } from "vitest";
import { sheetOnlyChange, carrySheet, minutesWords, sheetGaps, sheetRefusal, sheetSteps, sheetTexts, sumExpectedMin } from "@/core/job-sheet";
import { draftGraph, nodeToStep } from "@/core/job-draft";
import { mergeBranches } from "@/core/push-jobs";
import { chainGraph, titlesHash } from "@/core/job-chains";
import { JOB_CHAINS } from "@/core/job-chains/index";
import { normalizeBook } from "@/core/telegram-topics";
import { GraphSchema, NodeSchema, SEED_WORKFLOWS, type WfGraph } from "@/core/workflow";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));

import { upsertJobs } from "@/server/jobs";
import { RunRefused, updateWorkflow } from "@/server/workflows";

type Rows = Record<string, any>[];
const wf = (key: string): Record<string, any> => (h.db.workflow as unknown as { rows: Rows }).rows.find((w) => w.key === key)!;
const owner = { type: "user" as const, id: "u1" };
const agent = { type: "agent" as const, id: "mcp:Claude" };
const NOW = new Date("2026-11-22T10:00:00.000Z");

const g = (steps: Record<string, unknown>[]): WfGraph => ({
  nodes: [{ id: "start", type: "trigger", label: "بداية" }, ...steps.map((s) => ({ type: "step" as const, executor: "claude_mcp" as const, ...s }))] as WfGraph["nodes"],
  edges: steps.map((s, i) => ({ from: i === 0 ? "start" : (steps[i - 1]!.id as string), to: s.id as string })),
});

describe("the fields are optional and checked", () => {
  it("every seeded drawing and every T8 chain still parses, and the chain fingerprint is the titles only", () => {
    for (const s of SEED_WORKFLOWS) expect(GraphSchema.safeParse(s.graph).success).toBe(true);
    expect(JOB_CHAINS.length).toBeGreaterThan(0);
    const t = ["أ", "ب"];
    expect(titlesHash(t)).toBe(titlesHash(t.map((x) => ` ${x} `)));
    for (const c of JOB_CHAINS) {
      const base = SEED_WORKFLOWS.find((s) => s.key === c.key)?.graph;
      if (!base) continue;
      const made = chainGraph(c, base);
      if (made) expect(GraphSchema.safeParse(made).success).toBe(true);
    }
  });

  it("a step takes the new fields; wrong values are refused", () => {
    const ok = NodeSchema.safeParse({ id: "a", type: "step", label: "x", startedBy: "person:ali", handoffTo: "owner", resultTo: { kind: "telegram_topic", name: "المشاكل" }, expectedMin: 15, rules: "نص كامل" });
    expect(ok.success).toBe(true);
    for (const bad of [{ startedBy: "Ali" }, { startedBy: "person:" }, { handoffTo: "Some One" }, { resultTo: { kind: "email", name: "x" } }, { resultTo: { kind: "site" } }, { resultTo: { kind: "site", name: "x", extra: 1 } }, { expectedMin: 0 }, { expectedMin: 1.5 }, { expectedMin: 99999 }, { rules: "x".repeat(4001) }]) {
      expect(NodeSchema.safeParse({ id: "a", type: "step", label: "x", ...bad }).success, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("the minutes are added up by code and a missing one is never zero", () => {
  it("sums only what is written, skips switched-off steps, and says it is partial", () => {
    const graph = g([{ id: "a", label: "أ", expectedMin: 10 }, { id: "b", label: "ب", expectedMin: 5 }, { id: "c", label: "ج" }, { id: "d", label: "د", expectedMin: 100, disabled: true }]);
    expect(sumExpectedMin(graph)).toEqual({ sum: 15, counted: 2, of: 3, partial: true });
    expect(sumExpectedMin(g([{ id: "a", label: "أ" }])).sum).toBeNull();
    expect(sumExpectedMin(g([{ id: "a", label: "أ", expectedMin: 7 }])).partial).toBe(false);
  });
  it("says the minutes in words, and «—» for nothing", () => {
    expect([minutesWords(null), minutesWords(0), minutesWords(1), minutesWords(5), minutesWords(45), minutesWords(60), minutesWords(75), minutesWords(120)]).toEqual(["—", "—", "دقيقة", "5 دقايق", "45 دقيقة", "ساعة", "ساعة و15 دقيقة", "ساعتين"]);
  });
  it("the sheet lists the steps in the order the work goes, and a field not written is null", () => {
    const rows = sheetSteps(g([{ id: "a", label: "أ", startedBy: "claude", handoffTo: "site" }, { id: "b", label: "ب" }]));
    expect(rows.map((r) => [r.n, r.id, r.startedBy, r.handoffTo, r.expectedMin, r.resultTo])).toEqual([[1, "start", null, null, null, null], [2, "a", "claude", "site", null, null], [3, "b", null, null, null, null]]);
  });
});

describe("what is missing is said, never guessed", () => {
  const book = normalizeBook({ since: "2026-12-01T00:00:00.000Z", chats: {}, threads: {}, groups: [], topics: [] });
  it("a topic nobody wrote is the «ناقص» sentence; no register says nothing", () => {
    const graph = g([{ id: "a", label: "أ", resultTo: { kind: "telegram_topic", name: "توبيك مش مكتوب" } }, { id: "b", label: "ب", resultTo: { kind: "sheet", name: "شيت" } }]);
    expect(sheetGaps(graph, book)).toEqual([{ step: "a", text: "ناقص: توبيك «توبيك مش مكتوب» — ضيفه من الإعدادات ← تيليجرام" }]);
    expect(sheetGaps(graph, null)).toEqual([]);
  });
  it("a person of the directory must exist; site, owner, claude and muse always do", () => {
    const known = new Set(["ali"]);
    expect(sheetRefusal(g([{ id: "a", label: "أ", startedBy: "person:ali", handoffTo: "owner" }, { id: "b", label: "ب", startedBy: "muse", handoffTo: "claude" }]), known)).toBeNull();
    expect(sheetRefusal(g([{ id: "a", label: "أ", startedBy: "person:zed" }]), known)).toMatch(/zed/);
    expect(sheetRefusal(g([{ id: "a", label: "أ", handoffTo: "nobody" }]), known)).toMatch(/nobody/);
    expect(sheetRefusal(g([{ id: "a", label: "أ" }]), new Set())).toBeNull();
  });
});

describe("the site's own door", () => {
  it("rules and expectedMin are written, and are the owner's once he edits them", async () => {
    await upsertJobs({ jobs: [{ key: "sheet-a", name: "مهمة", domain: "ads", kind: "recurring" }] }, agent, NOW);
    await updateWorkflow("sheet-a", { rules: "ما نصرف قبل الموافقة", expectedMin: 30 }, owner, NOW);
    expect(wf("sheet-a")).toMatchObject({ rules: "ما نصرف قبل الموافقة", expectedMin: 30 });
    expect(wf("sheet-a").ownerEdited).toEqual(["expectedMin", "rules"]);
    await updateWorkflow("sheet-a", { rules: null, expectedMin: null }, owner, NOW);
    expect(wf("sheet-a")).toMatchObject({ rules: null, expectedMin: null });
  });
  it("a customer's phone or a key in the rules, in a step's rules or in a result name is refused with the same net", async () => {
    await upsertJobs({ jobs: [{ key: "sheet-b", name: "مهمة ب", domain: "ads", kind: "recurring" }] }, agent, NOW);
    await expect(updateWorkflow("sheet-b", { rules: "كلّم 0944123456" }, owner, NOW)).rejects.toBeInstanceOf(RunRefused);
    const step = { id: "a", label: "أ" };
    await expect(updateWorkflow("sheet-b", { graph: g([{ ...step, rules: "ايميل a@b.com" }]) }, owner, NOW)).rejects.toBeInstanceOf(RunRefused);
    await expect(updateWorkflow("sheet-b", { graph: g([{ ...step, resultTo: { kind: "sheet", name: "شيت", ref: "0944123456" } }]) }, owner, NOW)).rejects.toBeInstanceOf(RunRefused);
    expect(sheetTexts(g([{ ...step, rules: "R", resultTo: { kind: "site", name: "N", ref: "F" } }]), "J")).toEqual(expect.arrayContaining(["J", "R", "N", "F"]));
  });
  it("a person who is not in the directory is refused; one who is, passes; and the sheet fields are saved in the drawing", async () => {
    await upsertJobs({ jobs: [{ key: "sheet-c", name: "مهمة ج", domain: "ads", kind: "recurring" }] }, agent, NOW);
    await expect(updateWorkflow("sheet-c", { graph: g([{ id: "a", label: "أ", startedBy: "person:ghost" }]) }, owner, NOW)).rejects.toBeInstanceOf(RunRefused);
    await h.db.actor.create({ data: { key: "emp1", name: "موظف", kind: "person" } });
    await updateWorkflow("sheet-c", { graph: g([{ id: "a", label: "أ", startedBy: "person:emp1", handoffTo: "site", expectedMin: 12 }]) }, owner, NOW);
    expect(JSON.stringify(wf("sheet-c").graph)).toContain('"startedBy":"person:emp1"');
  });
});

describe("a change to the sheet alone keeps the version", () => {
  it("the notes are written in place: same version, same try; a real change of the steps is a new version", async () => {
    await upsertJobs({ jobs: [{ key: "sheet-d", name: "مهمة د", domain: "ads", kind: "recurring" }] }, agent, NOW);
    await updateWorkflow("sheet-d", { graph: g([{ id: "a", label: "أ" }]) }, owner, NOW);
    const v = wf("sheet-d").version;
    await updateWorkflow("sheet-d", { graph: g([{ id: "a", label: "أ", expectedMin: 20, handoffTo: "owner", rules: "ملاحظة" }]) }, owner, NOW);
    expect(wf("sheet-d").version).toBe(v);
    expect(JSON.stringify(wf("sheet-d").graph)).toContain('"expectedMin":20');
    await updateWorkflow("sheet-d", { graph: g([{ id: "a", label: "أ تانية", expectedMin: 20 }]) }, owner, NOW);
    expect(wf("sheet-d").version).toBe(v + 1);
  });
});

describe("a step made again keeps its sheet", () => {
  const sheet = { startedBy: "claude", handoffTo: "site", resultTo: { kind: "site" as const, name: "اللوحة" }, expectedMin: 9, rules: "قاعدة" };
  it("carrySheet copies only what the new node lacks", () => {
    const from = { id: "a", type: "step" as const, label: "x", ...sheet };
    expect(carrySheet(from, { id: "a", type: "step", label: "y" })).toMatchObject({ label: "y", ...sheet });
    expect(carrySheet(from, { id: "a", type: "step", label: "y", expectedMin: 3 }).expectedMin).toBe(3);
  });
  it("editing a step's words in the builder keeps the sheet", () => {
    const base = g([{ id: "a", label: "نفّذ: شي", ...sheet }]);
    const step = nodeToStep(base.nodes[1]!)!;
    const out = draftGraph([{ ...step, text: "شي تاني" }], { executor: "claude_mcp", triggerLabel: "بداية", keep: { base, ids: ["a"] } });
    expect(out.nodes.find((n) => n.id === "a")).toMatchObject({ ...sheet });
    expect(out.nodes.find((n) => n.id === "a")!.label).toContain("شي تاني");
  });
  it("the agent's pushed list (a piece) does not wipe it", () => {
    const base = g([{ id: "a", label: "قديم", piece: "free", slots: { text: "قديم" }, ...sheet }]);
    const m = mergeBranches(base, [{ id: "a", label: "جديد", piece: "free", slots: { text: "جديد" } }]);
    expect(m.graph?.nodes.find((n) => n.id === "a")).toMatchObject({ ...sheet });
  });
  it("a change only to the sheet is NOT a new version of the drawing (a passed «جرّب» still counts)", async () => {
    const { graphDiff, isChanged } = await import("@/core/workflow-edit");
    const a = g([{ id: "a", label: "أ" }]);
    const b = g([{ id: "a", label: "أ", expectedMin: 5 }]);
    expect(isChanged(graphDiff(a, b))).toBe(false);
    expect(sheetOnlyChange(a, b)).toBe(true);
    expect(sheetOnlyChange(a, a)).toBe(false);
    expect(isChanged(graphDiff(a, g([{ id: "a", label: "أ تانية" }])))).toBe(true);
  });
});

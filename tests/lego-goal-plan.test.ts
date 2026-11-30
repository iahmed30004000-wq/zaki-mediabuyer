/**
 * LEGO · L16 — «كيف نوصل؟» from the assistant: the question it is asked, the plan the site makes of its answer (an approval before anything that changes or sends, the site's own time), the template as the fallback,
 * and nothing made before the owner says yes.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readGoal } from "@/core/goals";
import { emptyDraft, pieceStep } from "@/core/job-draft";
import { goalWords, planLines, planQuestion, shapePlan } from "@/core/goal-plan";

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>,
  configured: true,
  privacy: false,
  drafts: [] as unknown[],
  answer: null as unknown,
  asked: [] as string[],
}));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/auth", () => ({ HttpError: class extends Error {}, currentCaller: async () => ({ id: "u1", role: "OWNER", demo: false }) }));
vi.mock("@/server/notify", () => ({ createNotification: async () => ({ created: true, id: "n" }) }));
vi.mock("@/server/handoffs", () => ({ requestRun: async () => ({ created: true }) }));
vi.mock("@/server/jobs-create", () => ({ createJobFromDraft: async (d: unknown) => (h.drafts.push(d), { kind: "job", key: "plan-job", href: "/tasks/plan-job" }) }));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: async () => ({ demo: false, totals: { current: { ordersIn: 100 } }, products: [] }) }));
vi.mock("@/server/assistant/config", () => ({ assistantConfigured: async () => h.configured, externalModelsOff: () => h.privacy }));
vi.mock("@/server/assistant/draft-job", () => ({
  draftJobFromSentence: async (q: string) => {
    h.asked.push(q);
    if (h.answer instanceof Error) throw h.answer;
    return h.answer;
  },
}));

import { acceptPlan, createGoal } from "@/server/goals";
import { proposePlan } from "@/server/goal-plan";

const OWNER = { id: "u1", role: "OWNER" as const, demo: false };
const NOW = new Date("2026-12-02T09:00:00Z"); // Wednesday noon, Amman
const facts = { name: "طلبات", counts: "ordersIn", unit: null, target: 700, period: "week" };
const reading = readGoal({ counts: "ordersIn", target: 700, period: "week" }, 180, NOW);
const assistantDraft = emptyDraft({ name: "خطة", assigneeKey: "gem", steps: [pieceStep("read", { slots: { sys: "sheets", what: "ورقة" } }), pieceStep("post", { slots: { sys: "pages", what: "منشور" } })] });

describe("the question and the plan", () => {
  it("the question carries the goal, its pace, the systems and the desks — and who, when and what", () => {
    const q = planQuestion(facts, reading, { assignee: "gem", systems: [{ name: "الشيت", capabilities: ["read", "rows"] }], desks: [{ name: "جيم", thinks: true }], until: "2026-12-05" });
    expect(q).toContain("المنفّذ: gem");
    expect(q).toContain("كل 6 ساعات لحد 2026-12-05");
    expect(q).toContain("وصلنا 180");
    expect(q).toContain("الشيت (read، rows)");
    expect(q).toContain("جيم (بيفكّر)");
    expect(q).toContain("استنّى موافقتي");
    expect(goalWords("ordersIn")).toBe("الطلبات الداخلة");
    expect(goalWords("counter:likes")).toBe("likes");
  });
  it("an approval goes before the first piece that changes or sends; none is added when there already is one or nothing changes", () => {
    const shaped = shapePlan(assistantDraft, facts, { until: "2026-12-05", assignee: "gem" }, "2026-12-05T20:59:00.000Z")!;
    expect(shaped.steps.map((s) => s.piece)).toEqual(["read", "approve", "post"]);
    expect(shaped.when).toEqual({ kind: "window", everyHours: 6, until: "2026-12-05T20:59:00.000Z" });
    const withGate = emptyDraft({ assigneeKey: "gem", steps: [pieceStep("read", { slots: { sys: "sheets", what: "x" } }), pieceStep("approve", { slots: { text: "الخطة" } }), pieceStep("post", { slots: { sys: "pages", what: "x" } })] });
    expect(shapePlan(withGate, facts, { until: "x", assignee: "gem" }, "iso")!.steps.map((s) => s.piece)).toEqual(["read", "approve", "post"]);
    const safe = emptyDraft({ assigneeKey: "gem", steps: [pieceStep("calc", { slots: { metric: "ordersIn" } }), pieceStep("notify", { slots: { how: "برنّة" } })] });
    expect(shapePlan(safe, facts, { until: "x", assignee: "gem" }, "iso")!.steps.map((s) => s.piece)).toEqual(["calc", "notify"]);
  });
  it("a draft with no pieces, or one that is not a piece of the catalog, is not a plan", () => {
    expect(shapePlan(null, facts, { until: "x", assignee: "gem" }, "iso")).toBeNull();
    expect(shapePlan(emptyDraft({ assigneeKey: "site" }), facts, { until: "x", assignee: "gem" }, "iso")).toBeNull();
    expect(shapePlan(emptyDraft({ assigneeKey: "gem", steps: [{ verb: "do", text: "اعمل شي" }] }), facts, { until: "x", assignee: "gem" }, "iso")).toBeNull();
    expect(planLines([{ verb: "do", text: "أ" }, { verb: "do", text: "ب" }])).toBe("1. أ\n2. ب");
  });
});

describe("«كيف نوصل؟»", () => {
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    h.configured = true;
    h.privacy = false;
    h.drafts.length = 0;
    h.asked.length = 0;
    h.answer = { draft: assistantDraft, sentence: "x", say: "جهّزتها", model: "m", costUsd: 0 };
    await h.db.actor.create({ data: { key: "gem", name: "جيم", kind: "agent", active: true, thinks: true, deskOrder: 1 } });
    await h.db.systemRow.create({ data: { key: "sheets", name: "الشيت", capabilities: ["read"], active: true, order: 0 } });
    await createGoal({ name: "طلبات", counts: "ordersIn", target: 700, period: "week" }, { type: "user", id: "u1" });
  });
  const key = () => (h.db.goal as unknown as { rows: { key: string }[] }).rows[0]!.key;

  it("with the assistant connected: its plan, shaped by the site, and nothing made", async () => {
    const p = await proposePlan(key(), OWNER, NOW);
    expect(p.source).toBe("assistant");
    expect(p.draft.steps.map((s) => s.piece)).toEqual(["read", "approve", "post"]);
    expect(p.note).toBeNull();
    expect(h.asked[0]).toContain("جيم");
    expect(h.drafts).toHaveLength(0);
  });
  it("the fixed template is the fallback: not connected, privacy mode, an error, or an answer with nothing sound", async () => {
    h.configured = false;
    expect(await proposePlan(key(), OWNER, NOW)).toMatchObject({ source: "template", note: expect.stringContaining("مش موصول") });
    h.configured = true;
    h.privacy = true;
    expect((await proposePlan(key(), OWNER, NOW)).note).toContain("الخصوصية");
    h.privacy = false;
    h.answer = new Error("down");
    expect((await proposePlan(key(), OWNER, NOW)).source).toBe("template");
    h.answer = { draft: null, sentence: null, say: "؟", model: "m", costUsd: 0 };
    expect((await proposePlan(key(), OWNER, NOW)).note).toContain("ما رجّع خطة سليمة");
    const t = await proposePlan(key(), OWNER, NOW);
    expect(t.draft.steps.map((s) => s.piece)).toEqual(["calc", "compare", "notify"]);
  });
  it("«اعملها مهمة» makes the task from the plan the owner saw (checked again); a bad one is refused", async () => {
    const p = await proposePlan(key(), OWNER, NOW);
    expect(await acceptPlan(key(), { type: "user", id: "u1" }, NOW, p.draft)).toEqual({ href: "/tasks/plan-job" });
    const d = h.drafts[0] as { steps: { piece: string }[]; when: { kind: string }; assigneeKey: string };
    expect(d.steps.map((s) => s.piece)).toEqual(["read", "approve", "post"]);
    expect(d.when.kind).toBe("window");
    await expect(acceptPlan(key(), { type: "user", id: "u1" }, NOW, emptyDraft({ assigneeKey: "gem" }))).rejects.toThrow(/مش سليمة/);
  });
});

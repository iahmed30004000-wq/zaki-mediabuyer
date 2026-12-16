/**
 * Task types (T10 · D172): data templates for «مهمة جديدة ← من نوع». Structure only; the sheet defaults flow into the drawing and the sum is the code's.
 */
import { describe, expect, it } from "vitest";
import { JobDraftSchema, draftGraph, draftToJob, normalizeDraft, validateDraft } from "@/core/job-draft";
import { RESULT_KINDS, STARTED_BY_FIXED, HANDOFF_FIXED, sheetSteps, sumExpectedMin } from "@/core/job-sheet";
import { TASK_TYPES, TASK_TYPE_KEYS, taskType, typeDraft, typeMinutes } from "@/core/task-types";
import { JOB_TEMPLATES } from "@/core/job-templates";
import { ammanInstant } from "@/core/dates";
import { privacyHits } from "@/gateway/privacy";

const NOW = new Date("2026-11-22T10:00:00.000Z");

describe("the task types", () => {
  it("the catalog lists the thirteen types in order, each with a title, a line, a result kind and what the owner fills", () => {
    expect(TASK_TYPES.map((t) => t.key)).toEqual([...TASK_TYPE_KEYS]);
    expect(TASK_TYPES).toHaveLength(13);
    for (const t of TASK_TYPES) {
      expect(t.title.length).toBeGreaterThan(1);
      expect(t.hint.length).toBeGreaterThan(1);
      expect(RESULT_KINDS).toContain(t.resultKind);
      expect(t.needs.length).toBeGreaterThan(1);
    }
  });

  it("every type is a sound draft that saves as a job, with the sheet defaults on every step and no rules", () => {
    for (const t of TASK_TYPES) {
      const d = typeDraft(t.key, NOW)!;
      expect(d).not.toBeNull();
      expect(JobDraftSchema.safeParse(normalizeDraft(d)).success, t.key).toBe(true);
      expect(validateDraft(normalizeDraft(d), NOW), t.key).toEqual({ ok: true });
      const spec = draftToJob(d, NOW, { kind: "agent", names: {} });
      const steps = sheetSteps(spec.graph).filter((s) => s.type !== "trigger");
      expect(steps).toHaveLength(t.steps.length);
      for (const s of steps) {
        expect([...STARTED_BY_FIXED]).toContain(s.startedBy);
        expect([...HANDOFF_FIXED, "claude", "muse"]).toContain(s.handoffTo);
        expect(s.expectedMin).toBeGreaterThan(0);
        expect(s.rules).toBeNull();
        expect(s.resultTo).toBeNull(); // the owner names the place: nothing is invented
      }
      expect(sumExpectedMin(spec.graph)).toMatchObject({ sum: typeMinutes(t), partial: false });
    }
  });

  it("the schedules: daily, weekly on a day that has not passed, one-time tomorrow, a test starts now, the session check every two hours", () => {
    expect(typeDraft("daily", NOW)!.when).toEqual({ kind: "daily", time: "09:30" });
    expect(typeDraft("weekly", NOW)!.when).toMatchObject({ kind: "weekly" });
    expect(typeDraft("once", NOW)!.when).toEqual({ kind: "once", date: "2026-11-23", time: "09:00" });
    expect(ammanInstant("2026-11-23", "09:00")!.getTime()).toBeGreaterThan(NOW.getTime());
    expect(typeDraft("product_test", NOW)!.when).toEqual({ kind: "now" });
    expect(typeDraft("session_check", NOW)!.when).toEqual({ kind: "hourly", from: "10:00", to: "22:00", everyHours: 2 });
    expect(typeDraft("ads_round", NOW)!.when).toEqual({ kind: "daily", time: "21:30" });
  });

  it("an unknown key is no type; every call gives a new draft; the existing six templates are untouched", () => {
    expect(typeDraft("nope", NOW)).toBeNull();
    expect(taskType("nope")).toBeUndefined();
    const a = typeDraft("daily", NOW)!;
    a.steps[0]!.sheet!.expectedMin = 999;
    expect(typeDraft("daily", NOW)!.steps[0]!.sheet!.expectedMin).toBe(5);
    expect(JOB_TEMPLATES).toHaveLength(6);
  });

  it("a type's defaults never overwrite what the node already says (editing a job keeps the owner's sheet)", () => {
    const d = typeDraft("daily", NOW)!;
    const first = draftToJob(d, NOW, { kind: "agent", names: {} }).graph;
    const mine = { ...first, nodes: first.nodes.map((n) => (n.id === "s1" ? { ...n, expectedMin: 40, startedBy: "muse" } : n)) };
    const ids = mine.nodes.filter((n) => n.type !== "trigger").map((n) => n.id);
    const again = draftGraph(d.steps, { executor: "agent", triggerLabel: "x", keep: { base: mine, ids } });
    const s1 = again.nodes.find((n) => n.id === "s1")!;
    expect(s1.expectedMin).toBe(40);
    expect(s1.startedBy).toBe("muse");
    expect(again.nodes.find((n) => n.id === "s2")!.expectedMin).toBe(15);
  });

  it("a draft with a bad sheet default is refused by the schema; the strict schema takes nothing else", () => {
    const d = normalizeDraft(typeDraft("daily", NOW)!);
    const bad = { ...d, steps: [{ ...d.steps[0]!, sheet: { startedBy: "someone" } }] };
    expect(JobDraftSchema.safeParse(bad).success).toBe(false);
    const extra = { ...d, steps: [{ ...d.steps[0]!, sheet: { expectedMin: 5, mystery: 1 } }] };
    expect(JobDraftSchema.safeParse(extra).success).toBe(false);
  });

  it("structure only: no digits of a number, no key, no phone or e-mail, no name in any title, step or need", () => {
    const words = TASK_TYPES.flatMap((t) => [t.title, t.hint, ...t.needs, ...t.steps.map((s) => s.text)]).join(" ");
    expect(privacyHits(words)).toEqual([]);
    expect(words).not.toMatch(/[0-9]/);
    expect(words).not.toMatch(/https?:|@/);
  });
});

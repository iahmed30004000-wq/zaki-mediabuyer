/**
 * D230 · a job is ONE line in «شغلات بدها انتباه»: several stopped runs fold into the latest, and a job with a stopped run AND missed moments keeps one card (the missed ones are counted in «و N قبلها»).
 */
import { describe, expect, it } from "vitest";
import { buildNow, type ViewJob, type ViewRun } from "@/core/tasks-view";

const NOW = new Date("2026-11-22T17:00:00.000Z");
const at = (hhmm: string) => new Date(`2026-11-22T${hhmm}:00.000Z`).toISOString();
const graph = (ids: string[]) => {
  const nodes = [{ id: "start", type: "trigger" as const, label: "بداية" }, ...ids.map((id) => ({ id, type: "step" as const, label: `خطوة ${id}`, executor: "claude_mcp" as const }))];
  return { nodes, edges: nodes.slice(1).map((n, i) => ({ from: nodes[i]!.id, to: n.id })) };
};
const job = (key: string, over: Partial<ViewJob> = {}): ViewJob => ({ key, number: 1, name: `مهمة ${key}`, domain: "ads", kind: "recurring", schedule: null, scheduleText: null, runsAt: null, endsAt: null, enabled: true, graceMin: 15, assigneeKey: "claude", graph: graph(["a", "b", "c"]), ...over } as ViewJob);
const run = (id: string, jobKey: string, status: string, over: Partial<ViewRun> = {}): ViewRun => ({ id, jobKey, status, trigger: "schedule", scheduledFor: null, startedAt: at("14:00"), heartbeatAt: null, finishedAt: null, endReason: null, summary: null, doneBy: null, nodeStates: {}, ...over } as ViewRun);
const names = { claude: "Claude الرئيسي" };

describe("one card a job", () => {
  it("two stopped runs of the same job are one card (the latest), «و 1 قبلها»", () => {
    const jobs = [job("oms-lesson", { name: "حلقة شرح الـOMS" })];
    const runs = [run("f1", "oms-lesson", "failed", { startedAt: at("10:00"), finishedAt: at("10:05") }), run("f2", "oms-lesson", "lost", { startedAt: at("14:00"), finishedAt: at("14:05") })];
    const d = buildNow({ jobs, runs, tasks: [], names, now: NOW });
    const stuck = d.lanes.find((l) => l.key === "stuck")!;
    expect(stuck.cards).toHaveLength(1);
    expect(stuck.cards[0]).toMatchObject({ id: "f2", more: 1 });
    expect(d.needs).toBe(1);
  });
  it("a job with a stopped run and missed moments is one card, not two", () => {
    const jobs = [job("fb-pages", { name: "محتوى صفحات فيسبوك", schedule: "0 * * * *" })];
    // v7 · 1-A: «فاتت» is the clock's own row only — the missed moments here are rows it wrote
    const runs = [run("f", "fb-pages", "failed", { startedAt: at("15:00"), finishedAt: at("15:05") }), run("m1", "fb-pages", "missed", { scheduledFor: at("13:00"), startedAt: at("13:00"), endReason: "missed" }), run("m2", "fb-pages", "missed", { scheduledFor: at("14:00"), startedAt: at("14:00"), endReason: "missed" })];
    const d = buildNow({ jobs, runs, tasks: [], names, now: NOW });
    const cards = d.lanes.filter((l) => l.key === "stuck" || l.key === "missed").flatMap((l) => l.cards).filter((c) => c.jobKey === "fb-pages");
    expect(cards).toHaveLength(1);
    expect(cards[0]!.id).toBe("f");
    expect(cards[0]!.more).toBeGreaterThan(0);
    expect(d.needs).toBe(1);
  });
  it("two different jobs stay two cards", () => {
    const jobs = [job("a"), job("b")];
    const runs = [run("fa", "a", "failed", { finishedAt: at("15:05") }), run("fb", "b", "failed", { finishedAt: at("15:05") })];
    expect(buildNow({ jobs, runs, tasks: [], names, now: NOW }).needs).toBe(2);
  });
});

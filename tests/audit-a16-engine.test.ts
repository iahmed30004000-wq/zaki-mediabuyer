/**
 * AUDIT A16 FINAL (D128): the site carries a task out itself. A queued run of a site task is taken once, its steps are run with a model that may only look and
 * ask, and the run says what happened — step by step. A task that is off is never taken, one with nothing written is broken with that reason, and a model that
 * cannot be reached breaks the step it was on.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
const s = vi.hoisted(() => ({ runs: [] as Row[], logs: [] as Row[], events: [] as Row[] }));

vi.mock("@/server/db", () => ({
  db: {
    workflowRun: {
      findMany: async () => s.runs.filter((r) => r.status === "queued"),
      findFirst: async ({ where }: Row) => s.runs.find((r) => r.status === where.status && r.doneBy === where.doneBy && r.heartbeatAt >= where.heartbeatAt.gte) ?? null,
      updateMany: async ({ where, data }: Row) => ({ count: s.runs.filter((r) => r.id === where.id && r.status === where.status).map((r) => Object.assign(r, data)).length }),
    },
  },
}));
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
// step 18: the staff names for the model (a test sets the mask it wants)
const mk = vi.hoisted(() => ({ mask: null as unknown }));
vi.mock("@/server/ai-staff", async () => ({ staffMask: async () => mk.mask ?? (await import("@/core/staff-mask")).NO_MASK }));
vi.mock("@/server/events", () => ({ emit: async (e: Row) => void s.events.push(e) }));
vi.mock("@/server/workflows", () => ({ logRun: async (c: Row) => (s.logs.push(c), { run: { id: "run1" } }) }));

import { engineSteps, engineSystem, NO_STEPS } from "@/core/engine";
import { engineOff, engineTools, isEngineJob, runEngine } from "@/server/engine";
import { AssistantError, type Llm, type LlmResponse } from "@/server/assistant/loop";

const NOW = new Date("2026-11-30T20:00:00Z");
const node = (id: string, label: string, over: Row = {}) => ({ id, type: "step" as const, label, executor: "system" as const, permission: "green" as const, ...over });
const graph = (...nodes: ReturnType<typeof node>[]) => ({ nodes: [{ id: "start", type: "trigger" as const, label: "كل يوم", executor: "system" as const, permission: "green" as const }, ...nodes], edges: [] });
const wf = (over: Row = {}) => ({ key: "loop", name: "حلقة", description: null, enabled: true, permission: "green", assigneeKey: "site", recipe: null, wake: "self", notifyOn: [], graph: graph(node("s1", "اقرا الطلبات"), node("s2", "اكتب الملخص")), ...over });
const queued = (over: Row = {}) => ({ id: "r1", ref: "manual-1", status: "queued", trigger: "manual", startedAt: NOW, scheduledFor: null, doneBy: null, heartbeatAt: null, workflow: wf(over) });
const say = (text: string): LlmResponse => ({ content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } });
function model(answers: (string | Error)[]) {
  const asked: { system: string; question: string; tools: string[] }[] = [];
  const llm: Llm = {
    create: async (req) => {
      asked.push({ system: req.system[0]!.text, question: JSON.stringify(req.messages.at(-1)!.content), tools: req.tools.map((t) => t.name) });
      const a = answers.shift() ?? "تمام";
      if (a instanceof Error) throw a;
      return say(a);
    },
  };
  return { llm, asked };
}
const run = (m: ReturnType<typeof model>) => runEngine(NOW, { llm: m.llm, tools: [], rules: async () => "ما بنصرف بلا موافقة" });
const states = () => s.logs.map((l) => (l.node ? `${l.node.id}:${l.node.status}` : (l.status ?? "beat")));

beforeEach(() => {
  Object.assign(s, { runs: [queued()], logs: [], events: [] });
  mk.mask = null;
});

describe("carrying a task out", () => {
  it("runs the steps in order, each logged, with the owner's rules and the step before — and ends with one line and the report", async () => {
    const m = model(["الخطوة الأولى خلصت", "الملخص: كلشي تمام\nتفاصيل"]);
    expect(await run(m)).toEqual({ ran: "loop", status: "ok" });
    expect(states()).toEqual(["s1:running", "s1:done", "s2:running", "s2:done", "ok"]);
    expect(m.asked[0]!.system).toContain("ما بنصرف بلا موافقة");
    expect(m.asked[1]!.question).toContain("الخطوة الأولى خلصت");
    expect(s.logs.at(-1)).toMatchObject({ summary: "الملخص: كلشي تمام", report: expect.stringContaining("1) اقرا الطلبات") });
    expect(s.runs[0]).toMatchObject({ status: "running", doneBy: "site" });
  });

  it("with staff names on codes the server-side model never reads a name, and the report has the real one (step 18)", async () => {
    const { buildStaffMask } = await import("@/core/staff-mask");
    mk.mask = buildStaffMask([{ key: "alfa", name: "ألفا إبسيلون" }]);
    s.runs = [queued({ description: "اتصلي مع ألفا إبسيلون وافحصي alfa" })];
    const m = model(["موظفة ١ خلّصت", "الملخص: تمام"]);
    await run(m);
    for (const a of m.asked) expect(`${a.system} ${a.question}`).not.toMatch(/ألفا|إبسيلون|alfa/i);
    expect(m.asked[0]!.system).toContain("موظفة ١");
    expect(s.logs.at(-1)!.report).toContain("ألفا إبسيلون خلّصت");
  });

  it("says when a number in the answer came from no tool", async () => {
    // the loop asks once for a repair; the model insists
    await run(model(["وصلنا 987654 طلب", "وصلنا 987654 طلب", "تمام"]));
    expect(s.logs.at(-1)!.report).toContain("ما انتأكدت");
  });

  it("NEGATIVE: a task that is off or black is not taken; two passes take a run once", async () => {
    for (const over of [{ enabled: false }, { permission: "black" }, { graph: graph(node("p", "قطعة", { piece: "read" })) }]) {
      s.runs = [queued(over)];
      const m = model([]);
      expect(await run(m), JSON.stringify(Object.keys(over))).toEqual({ ran: null });
      expect(m.asked).toEqual([]);
    }
    s.runs = [queued()];
    s.logs = [];
    const m = model([]);
    await Promise.all([run(m), run(m)]);
    expect(s.logs.filter((l) => l.status === "ok")).toHaveLength(1);
  });

  it("NEGATIVE: nothing written about the task is a broken run that says so — never guessed from the name", async () => {
    s.runs = [queued({ graph: graph(), description: null })];
    const m = model([]);
    expect(await run(m)).toMatchObject({ status: "failed", why: NO_STEPS });
    expect(m.asked).toEqual([]);
    expect(s.events[0]).toMatchObject({ kind: "run.failed" });
    expect(engineSteps(graph(), "اكتب موجز الصبح")).toEqual([{ id: null, title: "المهمة", instruction: "اكتب موجز الصبح" }]);
    expect(engineSteps(graph(node("a", "أ", { disabled: true })), null)).toEqual([]);
  });

  it("NEGATIVE: a model that refuses the key breaks the step it was on, with the engine's own words", async () => {
    const r = await run(model(["تمام", new AssistantError(502, "x", "auth")]));
    expect(r).toMatchObject({ status: "failed", why: expect.stringContaining("مفتاح المحرّك") });
    expect(s.logs.at(-1)).toMatchObject({ status: "failed", node: { id: "s2", status: "failed" } });
  });
});

describe("what the engine may do", () => {
  it("is handed nothing that writes outside: every tool is a read, except the two requests inside the site (the owner, Claude's queue)", () => {
    const tools = engineTools("ref", "loop", NOW);
    // asking Claude through the paid interface is there only for a task whose brain allows it (tests/audit-a16-brain.test.ts)
    expect(tools.filter((t) => t.access === "write").map((t) => t.name)).toEqual(["ask_owner", "hand_to_claude"]);
    expect(tools.map((t) => t.name)).toEqual(expect.arrayContaining(["get_numbers", "get_replies", "get_task_runs"]));
    expect(tools.map((t) => t.name)).not.toEqual(expect.arrayContaining(["propose_change"]));
    expect(engineSystem({ name: "n", description: null, rules: "", today: "2026-11-30" })).toContain("ask_owner");
  });

  it("is the site's task only: not a recipe, not another doer", () => {
    expect(isEngineJob(wf())).toBe(true);
    expect(isEngineJob(wf({ assigneeKey: "claude" }))).toBe(false);
    expect(isEngineJob(wf({ recipe: "stock" }))).toBe(false);
    expect(isEngineJob(wf({ wake: "site_run" }))).toBe(false);
  });

  it("stays off with nothing linked, and under internal-only privacy", () => {
    const before = { ...process.env };
    try {
      delete process.env.ENGINE_API_KEY;
      expect(engineOff()).toContain("مش مربوط");
      Object.assign(process.env, { ENGINE_BASE_URL: "https://m.example/v1", ENGINE_API_KEY: "key-example", ENGINE_MODEL: "m" });
      expect(engineOff()).toBeNull();
      process.env.PRIVACY_MODE = "internal_only";
      expect(engineOff()).toContain("الخصوصية");
    } finally {
      process.env = before;
    }
  });
});

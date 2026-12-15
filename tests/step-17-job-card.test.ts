/**
 * Step 17 · the assistant as a doer. The card is the plan; the code owns the list of paths, the gates and the cap.
 * G3: one test for each of the three lines (a path only from the fixed list · a changing tool only after a card · a job only from a signed-in session).
 */
import { describe, expect, it } from "vitest";
import { PATHS, PATH_KEYS, SELF_RUN_TOKEN_CAP, USES_PER_CARD, asksFirst, buildCard, checkPlan, estimateDailyTokens, pathAllowed, stageAfter, type PlanInput } from "@/core/job-card";
import { makeTools } from "@/server/assistant/tools";
import { runLoop, type Llm, type LlmRequest, type LlmResponse } from "@/server/assistant/loop";
import { NO_MASK } from "@/core/staff-mask";
import type { ToolCtx } from "@/server/assistant/tools";
import { engineTools } from "@/server/engine";

const plan = (over: Partial<PlanInput> = {}): PlanInput => ({ asked: "وقّف الإعلان الخاسر", understood: "بدك إيقاف إعلان", effect: "changes", options: [{ path: "meta_change", why: "أقل أثر" }], chosen: "meta_change", repeat: "none", ...over });

describe("the card: the paths are the code's", () => {
  it("every path names a real tool, a gate sentence and the capabilities the button needs", () => {
    for (const k of PATH_KEYS) {
      const d = PATHS[k];
      expect(d.label.length).toBeGreaterThan(2);
      expect(d.gates.length).toBeGreaterThan(5);
      expect(d.tokens).toBeGreaterThan(0);
      if (d.effect === "changes") expect(d.tool).not.toBeNull();
    }
  });
  it("up to three different paths, the chosen one among them, the effect matching its path", () => {
    expect(checkPlan(plan(), "OWNER")).toEqual({ ok: true });
    expect(checkPlan(plan({ options: [] }), "OWNER").ok).toBe(false);
    expect(checkPlan(plan({ options: [{ path: "show_numbers", why: "a" }, { path: "team_task", why: "b" }, { path: "meta_change", why: "c" }, { path: "job_draft", why: "d" }] }), "OWNER").ok).toBe(false);
    expect(checkPlan(plan({ options: [{ path: "meta_change", why: "a" }, { path: "meta_change", why: "b" }] }), "OWNER").ok).toBe(false);
    expect(checkPlan(plan({ chosen: "team_task" }), "OWNER").ok).toBe(false);
    expect(checkPlan(plan({ effect: "shows" }), "OWNER").ok).toBe(false);
  });
  it("the person asking must hold what the button needs: a role without it cannot even have the path on the card", () => {
    expect(pathAllowed("meta_change", "ADS_MANAGER")).toBe(true);
    expect(pathAllowed("meta_change", "OPS_MANAGER")).toBe(false);
    expect(checkPlan(plan({ options: [{ path: "meta_change", why: "a" }, { path: "team_task", why: "b" }] }), "ANALYST").ok).toBe(false);
  });
  it("the model\'s words on a card carry no numbers", () => {
    expect(checkPlan(plan({ understood: "وقف إعلان تكلفتو 9 دولار" }), "OWNER").ok).toBe(false);
    expect(checkPlan(plan({ options: [{ path: "meta_change", why: "فوق الحد ب 3" }] }), "OWNER").ok).toBe(false);
  });
  it("a repeat belongs to the scheduled job only, and one that would run by itself above the token cap asks first", () => {
    expect(checkPlan(plan({ effect: "changes", options: [{ path: "team_task", why: "a" }], chosen: "team_task", repeat: "repeat" }), "OWNER").ok).toBe(false);
    expect(estimateDailyTokens("job_draft", "repeat")).toBe(PATHS.job_draft.tokens * 24);
    expect(asksFirst("job_draft", "repeat")).toBe(true);
    expect(asksFirst("job_draft", "none")).toBe(false);
    expect(asksFirst("job_draft", "later")).toBe(PATHS.job_draft.tokens > SELF_RUN_TOKEN_CAP);
    const card = buildCard(plan({ effect: "changes", options: [{ path: "job_draft", why: "كل ساعة" }], chosen: "job_draft", repeat: "repeat" }));
    expect(card.asksFirst).toBe(true);
    expect(card.stage).toBe("planned");
  });
  it("the stage after the question is what the code saw run, never what the model said", () => {
    const card = buildCard(plan());
    expect(stageAfter(card, [])).toBe("planned");
    expect(stageAfter(card, [{ tool: "propose_change", ok: false }])).toBe("failed");
    expect(stageAfter(card, [{ tool: "propose_change", ok: true }])).toBe("proposed");
    expect(stageAfter(card, [{ tool: "create_task", ok: true }])).toBe("planned");
    expect(stageAfter(card, [{ tool: "propose_change", ok: false }, { tool: "propose_change", ok: true }])).toBe("proposed");
    expect(stageAfter(buildCard(plan({ options: [{ path: "job_draft", why: "a" }], chosen: "job_draft" })), [{ tool: "draft_job", ok: true }])).toBe("proposed");
    expect(stageAfter(buildCard(plan({ effect: "shows", options: [{ path: "show_numbers", why: "a" }], chosen: "show_numbers" })), [], "budget")).toBe("planned");
    expect(stageAfter(buildCard(plan({ effect: "shows", options: [{ path: "show_numbers", why: "a" }], chosen: "show_numbers" })), [])).toBe("done");
  });
});

// ───────────── the loop: no changing tool without a card, and never from the site's own doer ─────────────
const USAGE = { input_tokens: 10, output_tokens: 5 };
const ctx: ToolCtx = { caller: { id: "owner", role: "OWNER", demo: false }, now: new Date("2026-12-15T10:00:00Z"), place: null };
const reply = (content: LlmResponse["content"]): LlmResponse => ({ content, stop_reason: "tool_use", usage: USAGE });
const text = (t: string): LlmResponse => ({ content: [{ type: "text", text: t }], stop_reason: "end_turn", usage: USAGE });
function scripted(steps: ((req: LlmRequest) => LlmResponse)[]): Llm & { calls: LlmRequest[] } {
  const calls: LlmRequest[] = [];
  return {
    calls,
    create: async (req) => {
      calls.push(JSON.parse(JSON.stringify(req)));
      const s = steps[calls.length - 1];
      if (!s) throw new Error("script ran out");
      return s(req);
    },
  };
}
const run = (llm: Llm, tools = makeTools({ createTask: (async () => ({ id: "t1", title: "x", assignee: null, dueAt: null, status: "new" })) as never }), c = ctx) =>
  runLoop<ToolCtx>({ llm, model: "m", system: "s", tools, ctx: c, canWrite: true, now: c.now, mask: NO_MASK }, { question: "اعملي مهمة", history: [] });
const lastResults = (req: LlmRequest) => {
  const m = req.messages.at(-1)!;
  return (m.content as { content: string; is_error?: boolean }[]).map((b) => ({ error: !!b.is_error, text: b.content }));
};

describe("the loop: a tool that changes something needs a card first", () => {
  it("create_task with no card is refused in words, and nothing is written", async () => {
    const made: unknown[] = [];
    const tools = makeTools({ createTask: (async (i: unknown) => (made.push(i), { id: "t1", title: "x", assignee: null, dueAt: null, status: "new" })) as never });
    const llm = scripted([() => reply([{ type: "tool_use", id: "a", name: "create_task", input: { title: "تابع" } }]), (req) => {
      expect(lastResults(req)[0]).toMatchObject({ error: true });
      return text("ما انعملت");
    }]);
    const r = await run(llm, tools);
    expect(made).toHaveLength(0);
    expect(r.artifacts).toEqual([]);
  });
  it("a card for one path does not open another path's tool", async () => {
    const made: unknown[] = [];
    const tools = makeTools({ createTask: (async (i: unknown) => (made.push(i), { id: "t1", title: "x", assignee: null, dueAt: null, status: "new" })) as never });
    const plan1 = { asked: "اقتراح", understood: "اقتراح على إعلان", effect: "changes", options: [{ path: "meta_change", why: "الأنسب" }], chosen: "meta_change", repeat: "none" };
    const llm = scripted([() => reply([{ type: "tool_use", id: "p", name: "plan_job", input: plan1 }]), () => reply([{ type: "tool_use", id: "a", name: "create_task", input: { title: "تابع" } }]), (req) => {
      expect(lastResults(req)[0]).toMatchObject({ error: true });
      return text("لا");
    }]);
    await run(llm, tools);
    expect(made).toHaveLength(0);
  });
  it("the card asks, the path's own tool runs, and the card ends «done» because the code saw it run", async () => {
    const made: unknown[] = [];
    const tools = makeTools({ createTask: (async (i: unknown) => (made.push(i), { id: "t1", title: "تابع", assignee: null, dueAt: null, status: "new" })) as never });
    const p = { asked: "مهمة", understood: "مهمة للفريق", effect: "changes", options: [{ path: "team_task", why: "الأنسب" }, { path: "job_draft", why: "لو بدك موعد" }], chosen: "team_task", repeat: "none" };
    const llm = scripted([() => reply([{ type: "tool_use", id: "p", name: "plan_job", input: p }]), () => reply([{ type: "tool_use", id: "a", name: "create_task", input: { title: "تابع" } }]), () => text("انعملت")]);
    const r = await run(llm, tools);
    expect(made).toHaveLength(1);
    expect(r.artifacts[0]).toMatchObject({ kind: "job_card", card: { stage: "done", chosen: "team_task" } });
  });
  it("a write tool is refused with no card even when the list has no plan_job", async () => {
    const made: unknown[] = [];
    const tools = makeTools({ createTask: (async (i: unknown) => (made.push(i), { id: "t1", title: "x", assignee: null, dueAt: null, status: "new" })) as never }).filter((t) => t.name !== "plan_job");
    const llm = scripted([() => reply([{ type: "tool_use", id: "a", name: "create_task", input: { title: "تابع" } }]), () => text("لا")]);
    await run(llm, tools);
    expect(made).toHaveLength(0);
  });
  it("after «وقّف» the writes of the same turn do not run", async () => {
    const made: unknown[] = [];
    const tools = makeTools({ createTask: (async (i: unknown) => (made.push(i), { id: "t1", title: "x", assignee: null, dueAt: null, status: "new" })) as never });
    const ctl = new AbortController();
    const p = { asked: "مهمة", understood: "مهمة للفريق", effect: "changes", options: [{ path: "team_task", why: "الأنسب" }], chosen: "team_task", repeat: "none" };
    const llm = scripted([() => reply([{ type: "tool_use", id: "p", name: "plan_job", input: p }]), () => (ctl.abort(), reply([{ type: "tool_use", id: "a", name: "create_task", input: { title: "تابع" } }])), () => text("x")]);
    await runLoop<ToolCtx>({ llm, model: "m", system: "s", tools, ctx, canWrite: true, now: ctx.now, mask: NO_MASK, signal: ctl.signal }, { question: "اعملي مهمة", history: [] }).catch(() => undefined);
    expect(made).toHaveLength(0);
  });
  it("one card opens a few runs of its path, not unlimited ones", async () => {
    const made: unknown[] = [];
    const tools = makeTools({ createTask: (async (i: unknown) => (made.push(i), { id: "t1", title: "x", assignee: null, dueAt: null, status: "new" })) as never });
    const p = { asked: "مهمات", understood: "كم مهمة للفريق", effect: "changes", options: [{ path: "team_task", why: "الأنسب" }], chosen: "team_task", repeat: "none" };
    const one = (n: number) => () => reply([{ type: "tool_use", id: `c${n}`, name: "create_task", input: { title: `مهمة ${n}` } }]);
    const llm = scripted([() => reply([{ type: "tool_use", id: "p", name: "plan_job", input: p }]), one(1), one(2), one(3), one(4), () => text("خلصت")]);
    await run(llm, tools);
    expect(made).toHaveLength(USES_PER_CARD);
  });
  it("a path outside the list never becomes a card", async () => {
    const llm = scripted([() => reply([{ type: "tool_use", id: "p", name: "plan_job", input: { asked: "مهمة", understood: "فهمت", effect: "changes", options: [{ path: "wire_money", why: "سريع" }], chosen: "wire_money", repeat: "none" } }]), (req) => {
      expect(lastResults(req)[0]).toMatchObject({ error: true });
      return text("لا");
    }]);
    const r = await run(llm);
    expect(r.artifacts).toEqual([]);
  });
  it("a phone number inside the card is refused before it can reach a card", async () => {
    const llm = scripted([() => reply([{ type: "tool_use", id: "p", name: "plan_job", input: { asked: "كلّم 0791234567", understood: "اتصل", effect: "changes", options: [{ path: "team_task", why: "x y z" }], chosen: "team_task", repeat: "none" } }]), (req) => {
      expect(lastResults(req)[0]).toMatchObject({ error: true });
      return text("لا");
    }]);
    expect((await run(llm)).artifacts).toEqual([]);
  });
});

describe("a job starts only from a signed-in session", () => {
  it("the demo (no sign-in) gets no card", async () => {
    const demo: ToolCtx = { ...ctx, caller: { id: "demo-owner", role: "OWNER", demo: true } };
    const p = { asked: "مهمة", understood: "فهمت", effect: "changes", options: [{ path: "team_task", why: "الأنسب" }], chosen: "team_task", repeat: "none" };
    const llm = scripted([() => reply([{ type: "tool_use", id: "p", name: "plan_job", input: p }]), () => text("لا")]);
    expect((await run(llm, undefined, demo)).artifacts).toEqual([]);
  });
  it("the site's own doer (a job running by itself, an agent's text) is never given the card tool", () => {
    const names = engineTools("run1", "job1", new Date()).map((t) => t.name);
    expect(names).not.toContain("plan_job");
    expect(names).not.toContain("create_task");
  });
  it("nothing outside the signed-in chat reaches the loop: the only callers are the chat door and the sentence door", async () => {
    const { execSync } = await import("node:child_process");
    const users = execSync(`grep -rln "askAssistant\\|runAssistant" src --include=*.ts --include=*.tsx || true`).toString().split("\n").filter(Boolean).sort();
    expect(users.every((f) => !/telegram|webhook|gateway|jobs\//i.test(f))).toBe(true);
  });
});

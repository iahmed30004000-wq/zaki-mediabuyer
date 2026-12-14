/**
 * AUDIT A16 (D131): «العقل». A question to Claude is made only under the owner's monthly limit, costs are written on the run, at the limit it stops and says so
 * once, nothing private is sent, a number Claude made up is not repeated nor counted as data, and nothing goes to the Claude executor while it is off.
 */
import { NO_MASK } from "@/core/staff-mask";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

type Row = Record<string, any>;
const h = vi.hoisted(() => ({ db: null as any, settings: {} as Record<string, unknown>, notes: [] as Record<string, any>[], handoffs: [] as Record<string, any>[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => h.settings[k] }));
vi.mock("@/server/notify", () => ({ createNotification: async (n: Row) => (h.notes.some((x) => x.key === n.key) ? { created: false } : (h.notes.push(n), { created: true })) }));
vi.mock("@/server/handoffs", () => ({ createHandoff: async (i: Row) => (h.handoffs.push(i), { handoff: { id: "h1" }, created: true }) }));
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));

import { ASK_PER_RUN, askWorstUsd, brainOf, costText, underCap } from "@/core/brain";
import { askClaude, claudeSpend } from "@/server/brain";
import { engineTools } from "@/server/engine";
import { runLoop, type Llm } from "@/server/assistant/loop";

// the stand-in database stamps its rows on 22/11
const NOW = new Date("2026-11-22T12:00:00Z");
const RUN = { id: "run1", jobKey: "night", jobName: "جولة الليل" };
const sent: Row[] = [];
const claude = (text = "وقّفها: 6 فوق 5.", usage = { input_tokens: 1000, output_tokens: 200 }): Llm => ({
  create: async (req) => (sent.push(req), { content: [{ type: "text", text }], stop_reason: "end_turn", usage }),
});
const ask = (llm: Llm, facts = "تكلفة الطلب 6$ والحد 5$") => askClaude({ question: "منوقفها؟", facts }, RUN, NOW, { llm });

beforeEach(async () => {
  sent.length = 0;
  h.notes.length = 0;
  h.handoffs.length = 0;
  h.settings = { "tasks.claude_cap": 10, "routine.claude": { on: false, since: null, switched: [] } };
  h.db.agentRun.rows.length = 0;
  h.db.workflowRun.rows.length = 0;
  await h.db.workflowRun.create({ data: { id: "run1", workflowId: "w", ref: "r", costUsd: null } });
});

describe("the rules — pure", () => {
  it("the brain follows the executor; others have their own", () => {
    expect(brainOf({ assigneeKey: "site" })).toBe("server");
    expect(brainOf({ assigneeKey: "site", brain: "claude_api" })).toBe("claude_api");
    expect(brainOf({ assigneeKey: "claude", brain: "claude_api" })).toBe("claude_sub");
    expect(brainOf({ assigneeKey: "muse" })).toBeNull();
  });
  it("no limit, no call; over the limit, no call", () => {
    expect(underCap(0, 0.01, 0)).toBe("off");
    expect(underCap(9.995, 0.01, 10)).toBe("full");
    expect(underCap(1, 0.01, 10)).toBe("ok");
    expect(askWorstUsd(2000)).toBeGreaterThan(0);
    expect([costText(null), costText(0), costText(0.004), costText(1.2)]).toEqual(["—", "—", "أقل من 0.01$", "1.20$"]);
  });
});

describe("a question to Claude", () => {
  it("writes what it cost on the run and in the ledger, and adds up", async () => {
    const first = await ask(claude());
    expect(first).toMatchObject({ ok: true, text: "وقّفها: 6 فوق 5." });
    await ask(claude());
    // 1000 in at $2 and 200 out at $10 per million, twice
    expect(Number(h.db.workflowRun.rows[0].costUsd)).toBeCloseTo(0.008, 6);
    expect(await claudeSpend(NOW)).toBeCloseTo(0.008, 6);
    expect(sent[0]!.tools).toEqual([]);
  });
  it("NEGATIVE: without a limit nothing is sent", async () => {
    h.settings["tasks.claude_cap"] = 0;
    expect(await ask(claude())).toMatchObject({ ok: false });
    expect(sent).toHaveLength(0);
  });
  it("NEGATIVE: at the limit it stops, and the owner is told once", async () => {
    h.settings["tasks.claude_cap"] = 0.001;
    for (let i = 0; i < 3; i++) expect(await ask(claude())).toMatchObject({ ok: false, why: "وصل سقف Claude الشهري" });
    expect(sent).toHaveLength(0);
    expect(h.notes).toHaveLength(1);
  });
  it("NEGATIVE: a phone number never leaves", async () => {
    expect(await ask(claude(), "الزبون رقمه 0791234567")).toMatchObject({ ok: false });
    expect(sent).toHaveLength(0);
  });
  it("a number Claude made up is not repeated", async () => {
    const r = await ask(claude("كبّرها لـ 37 باليوم، التكلفة 6."));
    expect(r).toMatchObject({ ok: true, text: "كبّرها لـ — باليوم، التكلفة 6." });
  });
});

describe("the engine's two ways up", () => {
  const names = (t: { name: string }[]) => t.map((x) => x.name);
  const tool = (t: ReturnType<typeof engineTools>, n: string) => t.find((x) => x.name === n)!;
  const ctx = { caller: { id: "site", role: "OWNER", demo: false }, now: NOW, place: null } as never;

  it("asking Claude is there only for a task whose brain allows it, and only so many times", async () => {
    expect(names(engineTools("r", "night", NOW, []))).not.toContain("ask_claude");
    const t = engineTools("r", "night", NOW, [], { id: "run1", jobName: "جولة", llm: claude() });
    const results = [];
    for (let i = 0; i <= ASK_PER_RUN; i++) results.push(await tool(t, "ask_claude").run({ question: "؟", facts: "6" }, ctx));
    expect(results.map((r) => !!r.isError)).toEqual([false, false, false, true]);
    expect(sent).toHaveLength(ASK_PER_RUN);
  });

  it("NEGATIVE: nothing is handed to Claude while its executor is off", async () => {
    const t = engineTools("r", "night", NOW, []);
    expect((await tool(t, "hand_to_claude").run({ title: "قرار", why: "x" }, ctx)).isError).toBe(true);
    expect(h.handoffs).toHaveLength(0);
    h.settings["routine.claude"] = { on: true, since: null, switched: [] };
    expect((await tool(t, "hand_to_claude").run({ title: "قرار", why: "x" }, ctx)).isError).toBeFalsy();
    expect(h.handoffs[0]).toMatchObject({ workflow: "night", assignee: "claude", kind: "needs_input" });
  });

  it("an opinion's numbers back nothing", async () => {
    let turn = 0;
    const llm: Llm = {
      create: async () =>
        turn++ === 0
          ? { content: [{ type: "tool_use", id: "u1", name: "guess", input: {} }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } }
          : { content: [{ type: "text", text: "الميزانية 937" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } },
    };
    const guess = (opinion: boolean) => ({ name: "guess", description: "x", input: z.object({}), access: "read" as const, status: "x", opinion, run: async () => ({ data: { say: 937 }, sources: [], facts: [] }) });
    const go = (opinion: boolean) => ((turn = 0), runLoop({ llm, model: "m", system: "s", tools: [guess(opinion)], ctx: {}, canWrite: true, now: NOW, mask: NO_MASK }, { question: "؟", history: [] }));
    expect((await go(false)).verified).toBe(true);
    expect((await go(true)).verified).toBe(false);
  });
});

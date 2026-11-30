/** AUDIT A16 (D129): drafted steps are written only into a task that has none, an ungrounded line stays «ناقص: …», and the engine's model is the server's DeepSeek unless another is typed. */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));

import { planSteps, stepsGraph, StepsMap, type StepsJob } from "@/core/steps-import";
import { pickModel } from "@/core/engine";
import { GraphSchema } from "@/core/workflow";
import { testRow } from "@/server/connection-tests";

const start = { id: "start", type: "trigger" as const, label: "كل يوم 9", executor: "system" as const, permission: "green" as const };
const job = (key: string, steps = 0): StepsJob => ({ key, name: key, graph: { nodes: [start, ...Array.from({ length: steps }, (_, i) => ({ id: `s${i}`, type: "step" as const, label: "خطوة", executor: "system" as const, permission: "green" as const }))], edges: [] } });
const map = StepsMap.parse({ steps: { empty: [{ verb: "read", text: "أرقام مبارح" }, { verb: "wait_me", text: "أي صرف" }, { verb: "missing", text: "ناقص: مكان النشر" }], full: [{ verb: "tell", text: "x" }], ghost: [{ verb: "tell", text: "x" }] } });

describe("the steps list", () => {
  it("writes only where there is no step, and says what it leaves and what it does not know", () => {
    expect(planSteps([job("empty"), job("full", 2)], map)).toEqual({ add: [{ key: "empty", name: "empty", steps: 2, missing: 1 }], kept: [{ key: "full", name: "full" }], unknown: ["ghost"] });
  });

  it("keeps the task's own start, puts the steps in order, and a missing line reads as itself", () => {
    const g = stepsGraph(job("empty"), "claude_mcp", map.steps.empty!);
    expect(GraphSchema.safeParse(g).success).toBe(true);
    expect(g.nodes.map((n) => n.label)).toEqual(["كل يوم 9", "اقرا: أرقام مبارح", "استنى موافقتي: أي صرف", "ناقص: مكان النشر"]);
    expect(g.nodes[2]!.type).toBe("approval");
    expect(g.edges.length).toBe(3);
  });

  it("NEGATIVE: refuses a long line, an unknown verb or an extra field", () => {
    for (const bad of [{ verb: "read", text: "x".repeat(101) }, { verb: "spend", text: "x" }, { verb: "read", text: "x", run: true }]) expect(StepsMap.safeParse({ steps: { a1: [bad] } }).success).toBe(false);
  });
});

describe("«اختبر الربط» of the engine", () => {
  const run = async (answer: (url: string) => Response) => {
    const before = { ...process.env };
    Object.assign(process.env, { ENGINE_BASE_URL: "https://m.example/v1", ENGINE_API_KEY: "key-example" });
    delete process.env.ENGINE_MODEL;
    const asked: string[] = [];
    try {
      const r = await testRow("engine", "u", (async (u: string) => (asked.push(u), answer(u))) as unknown as typeof fetch);
      return { r, asked };
    } finally {
      process.env = before;
    }
  };

  it("takes the DeepSeek model when none is typed, makes one tiny chat call and says the model and the time", async () => {
    const { r, asked } = await run((u) => new Response(JSON.stringify(u.endsWith("/models") ? { data: [{ id: "other" }, { id: "ds/deepseek-chat" }] } : { choices: [{}] })));
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/ds\/deepseek-chat.*ملّي ثانية/);
    expect(asked).toEqual(["https://m.example/v1/models", "https://m.example/v1/chat/completions"]);
    expect(pickModel(["a", "b"])).toBeNull();
  });

  it("NEGATIVE: a refused key says so and never echoes it", async () => {
    const { r, asked } = await run(() => new Response("{}", { status: 401 }));
    expect(r.ok).toBe(false);
    expect(r.message).toContain("رفض المفتاح");
    expect(r.message).not.toContain("key-example");
    expect(asked).toHaveLength(1);
  });
});

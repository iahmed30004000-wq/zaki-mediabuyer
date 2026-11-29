/**
 * LEGO · the executor `agent` (docs/lego/SPEC.md · D84): a workflow or a node carried out by `agent` must name an active Actor of kind agent as its assignee.
 * The rule is pure (src/core/workflow.ts); the server applies it where a workflow is made or changed; the day shows the actor, not «النظام».
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { agentDoerRefusal, assigneeOfExecutor, type WfGraph } from "@/core/workflow";
import { actorLabel, scheduledItem, scheduledItems } from "@/core/day";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));

import { RunRefused, createWorkflow, updateWorkflow } from "@/server/workflows";

const actors = [
  { key: "gemini", kind: "agent", active: true },
  { key: "grok", kind: "agent", active: false },
  { key: "sara", kind: "person", active: true },
];
const graphWith = (node: object): WfGraph => ({ nodes: [{ id: "start", type: "trigger", label: "بداية" }, { id: "s1", type: "step", label: "اقرا الطلبات", ...node }], edges: [{ from: "start", to: "s1" }] }) as WfGraph;

describe("the rule (pure)", () => {
  it("lets a workflow through when it names an active agent, and does not touch the old executors", () => {
    expect(agentDoerRefusal({ executor: "agent", assigneeKey: "gemini" }, actors)).toBeNull();
    expect(agentDoerRefusal({ executor: "claude_mcp", assigneeKey: null }, actors)).toBeNull();
    expect(agentDoerRefusal({ executor: "person" }, actors)).toBeNull();
    expect(agentDoerRefusal({ graph: graphWith({ executor: "claude_mcp" }) }, actors)).toBeNull();
  });

  it("refuses, in Arabic, an executor agent with nobody named", () => {
    expect(agentDoerRefusal({ executor: "agent", assigneeKey: null }, actors)).toBe("اختار الوكيل اللي بينفّذها من الفريق");
    expect(agentDoerRefusal({ executor: "agent" }, actors)).toContain("اختار الوكيل");
  });

  it("refuses an actor that is not there, that is a person, or that is switched off", () => {
    expect(agentDoerRefusal({ executor: "agent", assigneeKey: "ghost" }, actors)).toContain("مش موجود بالفريق");
    expect(agentDoerRefusal({ executor: "agent", assigneeKey: "sara" }, actors)).toContain("مش وكيل");
    expect(agentDoerRefusal({ executor: "agent", assigneeKey: "grok" }, actors)).toContain("مطفي");
  });

  it("checks every node with executor agent, and says which step", () => {
    expect(agentDoerRefusal({ graph: graphWith({ executor: "agent", assignee: "gemini" }) }, actors)).toBeNull();
    const none = agentDoerRefusal({ graph: graphWith({ executor: "agent" }) }, actors);
    expect(none).toContain("الخطوة «اقرا الطلبات»");
    expect(none).toContain("اختار الوكيل");
    expect(agentDoerRefusal({ graph: graphWith({ executor: "agent", assignee: "sara" }) }, actors)).toContain("مش وكيل");
    expect(agentDoerRefusal({ graph: graphWith({ executor: "agent", assignee: "grok" }) }, actors)).toContain("مطفي");
  });

  it("the key of an executor agent is not guessed from the executor", () => {
    expect(assigneeOfExecutor("agent")).toBeNull();
  });
});

describe("the day shows that actor", () => {
  it("a workflow carried out by an agent is that agent's line, not the system's", () => {
    expect(scheduledItem({ name: "جولة", executor: "agent", assigneeKey: "gemini" }, "t").actor).toBe("gemini");
    expect(scheduledItems({ name: "جولة", executor: "agent", assigneeKey: "gemini" }, ["a", "b"]).map((i) => i.actor)).toEqual(["gemini", "gemini"]);
    expect(actorLabel("gemini", { gemini: "Gemini" })).toBe("Gemini");
  });
  it("with no key it stays the system's line, and the old executors read as before", () => {
    expect(scheduledItem({ name: "x", executor: "agent" }, "t").actor).toBe("system");
    expect(scheduledItem({ name: "x", executor: "agent", assigneeKey: null }, "t").actor).toBe("system");
    expect(scheduledItem({ name: "x", executor: "hermes", assigneeKey: "hermes" }, "t").actor).toBe("hermes");
    expect(scheduledItem({ name: "x", executor: "claude_mcp", assigneeKey: "claude" }, "t").actor).toBe("claude");
  });
});

describe("the server applies it", () => {
  const owner = { type: "user" as const, id: "u1" };
  const wf = (key: string) => (h.db.workflow as unknown as { rows: Record<string, any>[] }).rows.find((r) => r.key === key)!;

  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    for (const a of actors) await h.db.actor.create({ data: { key: a.key, name: a.key, kind: a.kind, active: a.active } });
    await h.db.workflow.create({ data: jobRow("daily", ["read"], { assigneeKey: "claude" }) });
  });

  it("changing the executor to agent without an assignee is refused, and nothing is written", async () => {
    await expect(updateWorkflow("daily", { executor: "agent" }, owner)).rejects.toThrow(RunRefused);
    expect(wf("daily").executor).toBe("claude_mcp");
    expect(wf("daily").assigneeKey).toBe("claude");
  });

  it("with an active agent it is written, and the key is kept", async () => {
    await updateWorkflow("daily", { executor: "agent", assigneeKey: "gemini" }, owner);
    expect(wf("daily").executor).toBe("agent");
    expect(wf("daily").assigneeKey).toBe("gemini");
    // a rename later does not drop it
    await updateWorkflow("daily", { name: "جولة" }, owner);
    expect(wf("daily").assigneeKey).toBe("gemini");
  });

  it("a person, a switched-off agent and a stranger are refused", async () => {
    for (const k of ["sara", "grok", "ghost"]) {
      const e = await updateWorkflow("daily", { executor: "agent", assigneeKey: k }, owner).catch((x) => x);
      expect(e).toBeInstanceOf(RunRefused);
      expect(wf("daily").executor).toBe("claude_mcp");
    }
  });

  it("a drawing with a step of executor agent needs a real agent too", async () => {
    const bad = graphWith({ executor: "agent", assignee: "sara" });
    await expect(updateWorkflow("daily", { graph: bad }, owner)).rejects.toThrow(RunRefused);
    await updateWorkflow("daily", { graph: graphWith({ executor: "agent", assignee: "gemini" }) }, owner);
    expect(wf("daily").version).toBe(2);
  });

  it("changing from agent to a known executor lets the key follow it again", async () => {
    await updateWorkflow("daily", { executor: "agent", assigneeKey: "gemini" }, owner);
    await updateWorkflow("daily", { executor: "hermes" }, owner);
    expect(wf("daily").assigneeKey).toBe("gemini"); // chosen by hand: it is kept, like any key somebody chose
  });

  it("a copy of a job carried out by an agent keeps that agent, and is refused if the agent was switched off since", async () => {
    await updateWorkflow("daily", { executor: "agent", assigneeKey: "gemini" }, owner);
    const copy = await createWorkflow({ name: "نسخة", copy_of: "daily" } as never, owner);
    expect(wf(copy.key).executor).toBe("agent");
    expect(wf(copy.key).assigneeKey).toBe("gemini");
    await h.db.actor.updateMany?.({ where: { key: "gemini" }, data: { active: false } });
    const row = (h.db.actor as unknown as { rows: Record<string, any>[] }).rows.find((r) => r.key === "gemini")!;
    row.active = false;
    await expect(createWorkflow({ name: "نسخة تانية", copy_of: "daily" } as never, owner)).rejects.toThrow(RunRefused);
  });
});

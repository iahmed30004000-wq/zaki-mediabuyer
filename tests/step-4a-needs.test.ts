/**
 * v7 · step 4-A (D247) — what a task NEEDS and what a doer HAS, as data. The pure rules (src/core/needs.ts), the save check with its three ways out, the laptop wait («مستنية اللابتوب») end to
 * end on the clock, the routine never being woken for a task that needs the laptop, and the warning for a doer who starts none of the steps. Nothing changes on deploy: a task that never said what it
 * needs is checked by nothing.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, settings: {} as Record<string, unknown> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  h.db = addUsers(makeFakeDb(new Date()));
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/settings", () => ({ getSetting: async (key: string) => (key in h.settings ? h.settings[key] : key === "owner.wake_kinds" ? [] : null) }));

import { WATCHDOG_SINCE_KEY } from "@/core/health";
import { DEFAULT_HAS, NEEDS, doerHas, doerStartsNone, doersWith, hasSettingOf, reaches, scheduleVerdict, waitsForLaptop } from "@/core/needs";
import { WAIT_WORDS, waitWhy, waitingSummary } from "@/core/presence";
import { runWordState, wordOf } from "@/core/state-word";
import { runWatchdog } from "@/jobs/watchdog";
import { claimHandoff, createHandoff, requestRun } from "@/server/handoffs";
import { WorkflowPatch, updateWorkflow } from "@/server/workflows";

type Rows = Record<string, any>[];
const rows = (name: "workflow" | "workflowRun" | "handoff" | "notification" | "setting" | "actor"): Rows => (h.db[name] as unknown as { rows: Rows }).rows;
const OLD = new Date(Date.UTC(2026, 10, 1));
const Z = (hh: number, mm = 0) => new Date(Date.UTC(2026, 10, 22, hh, mm));

describe("pure: what a doer has", () => {
  it("the built-in defaults: the site, n8n and Hermes are the server; Muse has her browser; Claude has tools only", () => {
    expect(doerHas("site", {})).toEqual(["server"]);
    expect(doerHas("muse", {})).toEqual(["muse_browser"]);
    expect(doerHas("claude", {})).toEqual([]);
    expect(doerHas("nobody", {})).toEqual([]);
    expect(doerHas(null, {})).toEqual([]);
    expect(DEFAULT_HAS.claude).toEqual([]);
  });
  it("the owner's row replaces the built-in one; a bad row never gives anybody anything", () => {
    const saved = hasSettingOf({ claude: ["laptop_browser", "junk", "laptop_browser", "nothing"], hermes: "x", __proto__: ["server"], muse: [] });
    expect(saved).toEqual({ claude: ["laptop_browser"], muse: [] });
    expect(doerHas("claude", saved)).toEqual(["laptop_browser"]);
    expect(doerHas("muse", saved)).toEqual([]);
    expect(hasSettingOf(null)).toEqual({});
    expect(hasSettingOf([1, 2])).toEqual({});
  });
  it("a task that never said what it needs (or needs nothing) is met by anyone", () => {
    expect(reaches(null, "claude", {})).toBe(true);
    expect(reaches("nothing", "claude", {})).toBe(true);
    expect(reaches("laptop_browser", "claude", {})).toBe(false);
    expect(reaches("laptop_browser", "claude", { claude: ["laptop_browser"] })).toBe(true);
    expect(doersWith("laptop_browser", ["claude", "muse", "hermes"], { hermes: ["laptop_browser"] })).toEqual(["hermes"]);
    expect(NEEDS).toContain("nothing");
  });
});

describe("pure: the save check — a to-the-minute schedule needs a doer who reaches the tool", () => {
  const base = { needs: "laptop_browser" as const, assigneeKey: "claude", flexible: false, timed: true };
  it("refused when the doer cannot reach it, and the message names the three ways out", () => {
    const v = scheduleVerdict(base, {}, ["claude", "hermes"]);
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.ways).toEqual(["site", "window", "doer"]);
    expect(v.message).toContain("1)");
    expect(v.message).toContain("2)");
    expect(v.message).toContain("3)");
    expect(v.message).toContain("نافذة نهار");
  });
  it("the doers that could take it are offered", () => {
    const v = scheduleVerdict(base, { hermes: ["laptop_browser"] }, ["claude", "hermes"]);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.others).toEqual(["hermes"]);
  });
  it("saved when it bends, has no time, needs nothing, never said, or its doer reaches it", () => {
    expect(scheduleVerdict({ ...base, flexible: true }, {}, []).ok).toBe(true);
    expect(scheduleVerdict({ ...base, timed: false }, {}, []).ok).toBe(true);
    expect(scheduleVerdict({ ...base, needs: "nothing" }, {}, []).ok).toBe(true);
    expect(scheduleVerdict({ ...base, needs: null }, {}, []).ok).toBe(true);
    expect(scheduleVerdict(base, { claude: ["laptop_browser"] }, []).ok).toBe(true);
    expect(scheduleVerdict({ ...base, needs: "server", assigneeKey: "site" }, {}, []).ok).toBe(true);
  });
});

describe("pure: the laptop wait", () => {
  it("waits only for the laptop's browser, and only while its own doer is not the laptop's", () => {
    expect(waitsForLaptop({ needs: "laptop_browser", assigneeKey: "claude" }, {})).toBe(true);
    expect(waitsForLaptop({ needs: "laptop_browser", assigneeKey: "claude" }, { claude: ["laptop_browser"] })).toBe(false);
    expect(waitsForLaptop({ needs: "server", assigneeKey: "claude" }, {})).toBe(false);
    expect(waitsForLaptop({ needs: null, assigneeKey: "claude" }, {})).toBe(false);
  });
  it("a slot waits «مستنية اللابتوب» until the laptop's doer was heard after it; a cut routine connection is not what it waits on", () => {
    const base = { slot: Z(7, 0), now: Z(7, 30), agent: true, lastSeenAt: Z(6, 0) as Date | null, hours: null, cut: false, laptop: true };
    expect(waitWhy(base)).toBe("laptop");
    expect(waitWhy({ ...base, cut: true })).toBe("laptop");
    expect(waitWhy({ ...base, lastSeenAt: Z(7, 5) })).toBeNull();
    expect(waitWhy({ ...base, lastSeenAt: null })).toBe("laptop");
  });
  it("the words round-trip: the run's line is read back as the same wait, and its state word is its own", () => {
    expect(waitingSummary(`${WAIT_WORDS.laptop} · لحد 09:00`)).toBe("laptop");
    expect(WAIT_WORDS.laptop).toBe("مستنية اللابتوب");
    expect(runWordState("queued", null, WAIT_WORDS.laptop)).toBe("wait_laptop");
    expect(wordOf("wait_laptop").word).toBe("مستنية اللابتوب");
  });
});

describe("pure: a doer who starts none of the steps", () => {
  const node = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: "step", ...extra });
  it("every step is another doer's: a warning (the case of task 77)", () => {
    expect(doerStartsNone({ assigneeKey: "claude", nodes: [node("t", { type: "trigger" }), node("a", { executor: "agent", assignee: "muse" }), node("b", { executor: "agent", assignee: "hermes" })] })).toEqual({ none: true, steps: 2 });
  });
  it("the Claude agents are one family, and a step that names no assignee is the task's own doer's", () => {
    expect(doerStartsNone({ assigneeKey: "claude", nodes: [node("a", { executor: "agent", assignee: "claude_desktop" })] }).none).toBe(false);
    expect(doerStartsNone({ assigneeKey: "claude", nodes: [node("a", { executor: "agent" })] }).none).toBe(false);
  });
  it("one step of his own, a step naming nobody, a switched-off step, or no steps at all: no warning", () => {
    expect(doerStartsNone({ assigneeKey: "claude", nodes: [node("a", { executor: "agent", assignee: "muse" }), node("b", { executor: "agent", assignee: "claude" })] }).none).toBe(false);
    expect(doerStartsNone({ assigneeKey: "claude", nodes: [node("a")] }).none).toBe(false);
    expect(doerStartsNone({ assigneeKey: "claude", nodes: [node("a", { executor: "agent", assignee: "muse" }), node("b", { disabled: true })] }).none).toBe(true);
    expect(doerStartsNone({ assigneeKey: "claude", nodes: [] })).toEqual({ none: false, steps: 0 });
    expect(doerStartsNone({ assigneeKey: null, nodes: [node("a", { executor: "agent", assignee: "muse" })] }).none).toBe(false);
  });
});

describe("the edit door: the save check on a real task", () => {
  const owner = { type: "user" as const, id: "u1" };
  beforeEach(async () => {
    h.settings = {};
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    await h.db.workflow.create({ data: { ...jobRow("hunt", ["read"], { domain: "ops", assigneeKey: "claude" }), createdAt: OLD, schedule: "0 9 * * *", flexible: false } });
  });
  const wf = () => rows("workflow")[0]!;

  it("the field has its values", () => {
    expect(WorkflowPatch.safeParse({ needs: "laptop_browser" }).success).toBe(true);
    expect(WorkflowPatch.safeParse({ needs: null }).success).toBe(true);
    expect(WorkflowPatch.safeParse({ needs: "wifi" }).success).toBe(false);
  });
  it("a to-the-minute task saying it needs the laptop, whose doer has none: refused with the three ways, and nothing written", async () => {
    await expect(updateWorkflow("hunt", { needs: "laptop_browser" }, owner)).rejects.toThrow(/1\).*2\).*3\)/s);
    expect(wf().needs ?? null).toBeNull();
  });
  it("the first way out: a daytime window (it bends) is saved", async () => {
    await updateWorkflow("hunt", { needs: "laptop_browser", flexible: true }, owner);
    expect(wf()).toMatchObject({ needs: "laptop_browser", flexible: true });
  });
  it("the third way out: another doer who has the tool is saved", async () => {
    h.settings["agents.has"] = { hermes: ["laptop_browser"] };
    await updateWorkflow("hunt", { needs: "laptop_browser", assigneeKey: "hermes" }, owner);
    expect(wf()).toMatchObject({ needs: "laptop_browser", assigneeKey: "hermes" });
  });
  it("a task that needs nothing is saved with its minute, and null takes the need off; one that needs the server (Claude has none) is refused the same way", async () => {
    await expect(updateWorkflow("hunt", { needs: "server" }, owner)).rejects.toThrow(/1\).*2\).*3\)/s);
    await updateWorkflow("hunt", { needs: "nothing" }, owner);
    expect(wf().needs).toBe("nothing");
    await updateWorkflow("hunt", { needs: null }, owner);
    expect(wf().needs).toBeNull();
  });
  it("a task with the need already on it cannot later get a to-the-minute schedule it cannot meet", async () => {
    await updateWorkflow("hunt", { needs: "laptop_browser", flexible: true }, owner);
    await expect(updateWorkflow("hunt", { flexible: false }, owner)).rejects.toThrow();
    expect(wf().flexible).toBe(true);
  });
});

describe("the clock: a task that needs the laptop waits «مستنية اللابتوب» and is never sent to the routine", () => {
  async function setSince(at: Date) {
    await h.db.setting.create({ data: { key: WATCHDOG_SINCE_KEY, value: { at: at.toISOString() } } });
  }
  beforeEach(async () => {
    h.settings = {};
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    h.db.lock.held = false;
    await setSince(OLD);
    // Claude is awake (his word is after the slots below); Hermes is the laptop's doer and was last heard hours before the first slot
    await h.db.actor.create({ data: { key: "claude", name: "Claude الرئيسي", kind: "agent", lastSeenAt: Z(10, 10) } });
    await h.db.apiToken.create({ data: { name: "claude", tokenHash: "h-claude", prefix: "mb_claude", actorKey: "claude" } });
    await h.db.actor.create({ data: { key: "hermes", name: "Hermes", kind: "agent", lastSeenAt: Z(3, 0) } });
    await h.db.apiToken.create({ data: { name: "hermes", tokenHash: "h-hermes", prefix: "mb_hermes", actorKey: "hermes" } });
    h.settings["agents.has"] = { hermes: ["laptop_browser"] };
  });
  const addJob = (key: string, extra: Record<string, unknown> = {}) => h.db.workflow.create({ data: { ...jobRow(key, ["read", "judge"]), schedule: "0 * * * *", wake: "site", assigneeKey: "claude", createdAt: OLD, ...extra } });

  it("the doer of the task is awake, the laptop's is not: the latest slot waits «مستنية اللابتوب», the older ones are set aside, none is «فاتت»", async () => {
    await addJob("browse", { needs: "laptop_browser" });
    const out = await runWatchdog(Z(10, 20));
    expect(out.errors).toEqual([]);
    const all = rows("workflowRun");
    expect(all.filter((r) => r.status === "missed")).toHaveLength(0);
    const open = rows("handoff").filter((x) => x.status === "open");
    expect(open.length).toBeLessThanOrEqual(1);
    const latest = all.find((r) => r.status === "queued");
    expect(latest).toBeTruthy();
    expect(waitingSummary(latest!.summary)).toBe("laptop");
    expect(all.filter((r) => r.status === "skipped").every((r) => String(r.summary).startsWith("انتخطّت"))).toBe(true);
  });
  it("the same task without the need: his own doer is awake, so nothing waits (no change on deploy)", async () => {
    await addJob("plain");
    await runWatchdog(Z(10, 20));
    expect(rows("workflowRun").filter((r) => waitingSummary(r.summary) === "laptop")).toHaveLength(0);
  });
  it("nobody marked as the laptop's doer: the task waits the same way (a missing doer is a wait, not a failure)", async () => {
    h.settings["agents.has"] = {};
    await addJob("browse", { needs: "laptop_browser" });
    await runWatchdog(Z(10, 20));
    expect(rows("workflowRun").filter((r) => r.status === "missed")).toHaveLength(0);
    expect(rows("workflowRun").some((r) => waitingSummary(r.summary) === "laptop")).toBe(true);
  });
  it("the laptop's doer was heard after the slot: the slot is his to take and is no longer said to wait", async () => {
    await addJob("browse", { needs: "laptop_browser" });
    await h.db.actor.update({ where: { key: "hermes" }, data: { lastSeenAt: Z(10, 15) } });
    await runWatchdog(Z(10, 20));
    expect(rows("workflowRun").filter((r) => waitingSummary(r.summary) === "laptop")).toHaveLength(0);
  });
});

describe("the request itself: who may take a task that needs the laptop", () => {
  const owner = { type: "user" as const, id: "u1" };
  const agent = { type: "agent" as const, id: "mcp:x" };
  beforeEach(async () => {
    h.settings = {};
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    await h.db.workflow.create({ data: { ...jobRow("browse", ["read"]), assigneeKey: "claude", needs: "laptop_browser", createdAt: OLD } });
  });
  const open = () => rows("handoff").filter((x) => x.status === "open");

  it("«شغّل هلق» goes to the laptop's doer when the owner named one, and the run says «مستنية اللابتوب»", async () => {
    h.settings["agents.has"] = { hermes: ["laptop_browser"] };
    const r = await requestRun("browse", owner, Z(10, 0));
    expect(r.handoff.assignee).toBe("hermes");
    expect(rows("workflowRun").some((x) => waitingSummary(x.summary) === "laptop")).toBe(true);
  });
  it("the clock's own request (it names the task's doer by default) is redirected the same way", async () => {
    h.settings["agents.has"] = { hermes: ["laptop_browser"] };
    const r = await createHandoff({ workflow: "browse", kind: "manual_run", title: "t", assignee: "claude" }, { type: "system", id: "watchdog" }, Z(10, 0));
    expect(r.handoff.assignee).toBe("hermes");
  });
  it("an agent that has no laptop browser cannot take it (nobody named: it waits); the laptop's doer can, and so can the owner", async () => {
    const r = await requestRun("browse", owner, Z(10, 0));
    const id = open()[0]!.id as string;
    expect(r.handoff.assignee).toBe("claude");
    await expect(claimHandoff(id, "Claude", agent, Z(10, 1), { actorKey: "claude" })).rejects.toMatchObject({ status: 409 });
    expect(open()).toHaveLength(1);
    // an older token tied to nobody acts as Claude: refused the same way
    await expect(claimHandoff(id, "Claude", agent, Z(10, 1), {})).rejects.toMatchObject({ status: 409 });
    h.settings["agents.has"] = { claude: ["laptop_browser"] };
    await claimHandoff(id, "Claude", agent, Z(10, 2), { actorKey: "claude" });
    expect(rows("handoff")[0]!.status).toBe("claimed");
  });
  it("a task that never said what it needs is taken as always", async () => {
    await h.db.workflow.create({ data: { ...jobRow("plain", ["read"]), assigneeKey: "claude", createdAt: OLD } });
    await requestRun("plain", owner, Z(10, 0));
    const id = open().find((x) => x.workflowKey === "plain")!.id as string;
    await claimHandoff(id, "Claude", agent, Z(10, 1), { actorKey: "claude" });
    expect(rows("handoff").find((x) => x.id === id)!.status).toBe("claimed");
  });
});

describe("the files", () => {
  it("the routine's text no longer sends the owner's-computer tasks to it, and the migration only adds a column", () => {
    const routine = readFileSync("docs/CLAUDE_ROUTINE.md", "utf8");
    expect(routine).toContain("مستنية اللابتوب");
    const sql = readFileSync("prisma/migrations/20261223090000_task_needs/migration.sql", "utf8");
    expect(sql.split("\n").filter((l) => l.trim() && !l.startsWith("--"))).toEqual(['ALTER TABLE "Workflow" ADD COLUMN "needs" TEXT;']);
  });
});

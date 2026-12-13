/**
 * v7 · 1-B — ONE WORD for anything that waits on the owner: «بانتظار قرارك». A search over the whole source and over every renderer: a run that waits on his decision is never «واقفة», never a second spelling,
 * and the screens that say «بانتظار موافقتك» about an ad plan, an order or a change set are exactly the ones listed (and left alone on purpose).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runEventRow } from "@/core/events";
import { jobStatus } from "@/core/jobs";
import { OWNER_WAIT_WORD } from "@/core/owner-wait";
import { runSentence } from "@/core/run-state";
import { buildRunTable, TABLE_WORD } from "@/core/run-table";
import { STATE_WORDS } from "@/core/state-word";
import { buildNow, stateOfRun, type ViewJob, type ViewRun } from "@/core/tasks-view";
import { LANE_KEYS } from "@/core/tasks-view";

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
  });

/** the spellings this word replaced: none of them may come back */
const OLD = ["بانتظار المالك", "بدّها قرارك", "بدها قرارك", "ناطرين قرارك", "بدها موافقتك", "ناطرة موافقتك"];
/** «بانتظار موافقتك» is the word of an AD PLAN, an ORDER or a change set (not of a task's run): these screens keep it, on purpose (listed in the PR) */
const KEPT = new Set([
  "src/components/ads/ads-view.tsx",
  "src/components/settings/editors.tsx",
  "src/components/work/orders-section.tsx",
  "src/core/assistant.ts",
  "src/core/notify-plan.ts",
  "src/core/rules.ts",
  "src/core/studio-launch.ts",
  "src/jobs/alerts.ts",
  "src/lib/launch-view.ts",
  "src/server/ads-actions.ts",
  "src/server/assistant/tools.ts",
  "src/server/goals.ts",
  "src/server/safety-net.ts",
]);

describe("the source says one word", () => {
  const all = files("src").map((f) => [f, readFileSync(f, "utf8")] as const);
  it("no old spelling is left anywhere in src (a run's code may name the old word only in a comment that says it is gone — none does)", () => {
    const bad = all.filter(([, s]) => OLD.some((w) => s.includes(w))).map(([f]) => f);
    // left alone: the yellow flag of a CREATIVE in the launch wizard (and the comment of the writer that names it) and the text of an MCP tool (the contract is not touched by a word change)
    expect(bad.filter((f) => !["src/components/ads/launch-wizard.tsx", "src/agents/writer.ts", "src/server/assistant/tools.ts"].includes(f.replaceAll("\\", "/")))).toEqual([]);
  });
  it("«بانتظار موافقتك» appears only in the screens that are about an ad plan, an order or a change set", () => {
    const where = all.filter(([, s]) => s.includes("بانتظار موافقتك")).map(([f]) => f.replaceAll("\\", "/"));
    expect(where.filter((f) => !KEPT.has(f))).toEqual([]);
  });
});

describe("every renderer of a run that waits on the owner says «بانتظار قرارك» and never «واقفة»", () => {
  const graph = { nodes: [{ id: "start", type: "trigger", label: "ب" }, { id: "g", type: "approval", label: "موافقة" }, { id: "c", type: "step", label: "كمّل" }], edges: [{ from: "start", to: "g" }, { from: "g", to: "c" }] } as never;
  const at = "2026-11-30T09:00:00.000Z";
  const now = new Date("2026-11-30T09:30:00Z");
  const wait: ViewRun = { id: "r", jobKey: "j", status: "waiting", trigger: "schedule", scheduledFor: at, startedAt: at, heartbeatAt: null, finishedAt: null, endReason: null, summary: null, doneBy: null, nodeStates: { g: { status: "approval", at } } as never };
  const job: ViewJob = { key: "j", number: 1, name: "مهمة", domain: "ops", kind: "recurring", schedule: "0 9 * * *", scheduleText: null, runsAt: null, endsAt: null, enabled: true, graceMin: 15, assigneeKey: "claude", graph } as never;
  const texts: [string, string][] = [];

  it("the run's own word and sentence", () => {
    const state = stateOfRun(wait, graph);
    expect(state).toBe("approval");
    texts.push(["state word", STATE_WORDS[state].word], ["sentence", runSentence({ graph, assigneeName: null }, wait as never, now)], ["table word", TABLE_WORD.decision]);
  });
  it("the badge of its task and the lane of «هلق»", () => {
    texts.push(["badge", jobStatus({ enabled: true, kind: "recurring", finishedAt: null, endsAt: null } as never, { status: "waiting", owner: true }, now).label]);
    expect(LANE_KEYS[0]).toBe("decision");
    const lanes = buildNow({ jobs: [job], runs: [wait], tasks: [], names: {}, now, workday: { from: Date.parse("2026-11-30T03:00:00Z"), to: Date.parse("2026-12-01T03:00:00Z") } } as never) as unknown as { lanes?: { key: string; cards: { sentence: string; state: string }[] }[] };
    const decision = (lanes.lanes ?? []).find((l) => l.key === "decision");
    expect(decision?.cards.length).toBe(1);
    texts.push(["card", decision!.cards[0]!.sentence]);
  });
  it("the table row and its line, and the notice of the hourly digest", () => {
    const table = buildRunTable({ jobs: [job as never], runs: [wait], window: { bounds: { from: new Date("2026-11-30T03:00:00Z"), to: new Date("2026-12-01T03:00:00Z") } }, now, names: {} });
    const row = table.find((r) => r.id === "r")!;
    expect(row.state).toBe("decision");
    texts.push(["row word", row.word], ["row line", row.broke ?? ""]);
    const ev = runEventRow({ kind: "run.owner_wait", runId: "r", jobKey: "j", jobName: "مهمة", minutes: 30 });
    texts.push(["notice title", ev.title], ["notice body", ev.body]);
  });
  it("none of them says «واقفة» or an old spelling; the word of the owner is in the ones that name the wait", () => {
    expect(texts.length).toBeGreaterThan(6);
    for (const [name, t] of texts) {
      expect(t, name).not.toContain("واقفة");
      for (const w of OLD) expect(t, name).not.toContain(w);
    }
    for (const name of ["state word", "sentence", "table word", "badge", "card", "row word", "notice title", "notice body"]) expect(texts.find(([n]) => n === name)![1], name).toContain(OWNER_WAIT_WORD);
  });
});

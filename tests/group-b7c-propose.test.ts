/** B7c · the group rules' proposals: each decision goes the way its kind of change already goes, on the owner's press, once per group per day. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GroupDecision, GroupFacts } from "@/core/group-rules";
import type { NightDecision } from "@/core/rulebook";

const s = vi.hoisted(() => ({
  plan: { gate: null as string | null, rows: [] as unknown[], held: [] as unknown[], off: 0 },
  acted: [] as NightDecision[],
  actResult: { changes: 0, skipped: 0, requests: 0, alarms: 0 },
  proposals: [] as Record<string, unknown>[],
  proposeState: "pending_approval",
  proposeFails: false,
  runFails: false,
  stopped: [] as string[],
  reverted: [] as string[],
  modes: null as unknown,
  runs: [] as Record<string, unknown>[],
  recent: false,
  owner: true,
  demo: false,
  audits: [] as unknown[],
}));
vi.mock("@/server/group-plan", () => ({ planGroups: async () => s.plan }));
vi.mock("@/jobs/night-round", () => ({
  actOnDecisions: async (d: NightDecision[]) => {
    s.acted = d;
    return s.actResult;
  },
}));
vi.mock("@/server/changes", () => ({
  propose: async (p: Record<string, unknown>) => {
    if (s.proposeFails) throw new Error("refused");
    s.proposals.push(p);
    return { id: `cs${s.proposals.length}`, state: s.proposeState };
  },
}));
vi.mock("@/server/db", () => ({ db: { ruleRun: { findFirst: async () => null, findMany: async ({ where }: { where: { rule: string | { in: string[] }; targetId: { in: string[] } } }) => {
        const stopQuery = typeof where.rule === "object";
        if (stopQuery && (where.rule as { in: string[] }).in.includes("adset_revert")) {
          expect((where.rule as { in: string[] }).in).toEqual(["adset_revert", "group_revert"]);
          return s.reverted.filter((t) => where.targetId.in.includes(t)).map((targetId) => ({ targetId }));
        }
        if (stopQuery) return s.stopped.filter((t) => where.targetId.in.includes(t)).map((targetId) => ({ targetId }));
        return s.recent ? where.targetId.in.map((targetId) => ({ targetId })) : [];
      }, create: async ({ data }: { data: Record<string, unknown> }) => {
        if (s.runFails) throw new Error("db");
        s.runs.push(data);
      },
    },
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k === "rules.modes" ? s.modes : null) }));
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, action: string, _t: unknown, c: { after: unknown }) => void s.audits.push({ action, after: c.after }) }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!s.owner) throw new (await orig<typeof import("@/server/auth")>()).HttpError(403, "no");
    return { id: "o", role: "OWNER", demo: s.demo };
  },
}));

import { runGroups } from "@/jobs/group-run";
import { POST } from "@/app/api/groups/propose/route";

const NOW = new Date("2026-12-16T12:00:00Z");
const facts: GroupFacts = { costPerOrder: 2.4, orders: 20, spendUsd: 48, budget: 100, preRaiseBudget: null, daysSinceChange: 5 };
const row = (id: string, decision: GroupDecision, over: Record<string, unknown> = {}) => ({ adSetId: id, accountMetaId: "act_1", liveSetsInCampaign: 2, name: `مجموعة ${id}`, country: "SY", productCode: "KAMA", facts, decision, ...over });
const raise: GroupDecision = { action: "raise", why: "تكلفة الطلب $2.40، تحت $3.00: زيادة 25%", from: 100, to: 125 };
const revert: GroupDecision = { action: "revert", why: "فوق $3.00 بعد الزيادة", from: 125, to: 100 };
const stop: GroupDecision = { action: "stop_replace", why: "فوق $4.00", replacement: { budget: 80, sameProduct: true, samePage: true, startsPaused: true } };

beforeEach(() => {
  Object.assign(s, { plan: { gate: null, rows: [], held: [], off: 0 }, acted: [], actResult: { changes: 0, skipped: 0, requests: 0, alarms: 0 }, proposals: [], proposeState: "pending_approval", proposeFails: false, runFails: false, stopped: [], reverted: [], modes: null, runs: [], recent: false, owner: true, demo: false, audits: [] });
});

describe("runGroups", () => {
  it("a gate (stale data, every country off) proposes nothing", async () => {
    s.plan = { gate: "البيانات متأخرة", rows: [row("S1", raise)], held: [], off: 0 };
    expect(await runGroups(NOW)).toMatchObject({ gate: "البيانات متأخرة", raised: 0 });
    expect(s.proposals).toEqual([]);
    expect(s.acted).toEqual([]);
  });
  it("a raise is ONE raise_step change set with the budget before and after, waiting for the owner by his level, and logged", async () => {
    s.plan.rows = [row("S1", raise)];
    const r = await runGroups(NOW);
    expect(r).toMatchObject({ judged: 1, waiting: 1, raised: 0 });
    expect(s.proposals).toHaveLength(1);
    expect(s.proposals[0]).toMatchObject({ source: "rule", sourceRef: "group_raise", kind: "raise_step", accountMetaId: "act_1", items: [{ op: "set_budget", objectType: "adset", objectId: "S1", before: { dailyBudget: 100 }, after: { dailyBudget: 125 } }] });
    expect(s.runs[0]).toMatchObject({ rule: "group_raise", targetId: "S1", changeSetId: "cs1" });
  });
  it("rule modes on the raise: عارض proposes nothing and tells; بزر تأكيد forces the approval; تنفيذي on a rule that spends is carried out as بزر تأكيد; no choice = as today", async () => {
    s.plan.rows = [row("S1", raise)];
    s.modes = { group_raise: "show" };
    expect(await runGroups(NOW)).toMatchObject({ shown: 1, waiting: 0, raised: 0 });
    expect(s.proposals).toEqual([]);
    expect(s.runs[0]).toMatchObject({ rule: "group_raise", targetId: "S1", action: "shown" });
    s.runs = [];
    s.modes = { group_raise: "confirm" };
    await runGroups(NOW);
    expect(s.proposals[0]).toMatchObject({ forceApproval: true });
    s.proposals = [];
    s.modes = { group_raise: "auto" };
    await runGroups(NOW);
    expect(s.proposals[0]).toMatchObject({ forceApproval: true }); // spending never runs by itself, whatever the mode
    s.proposals = [];
    s.modes = null;
    await runGroups(NOW);
    expect(s.proposals[0]).not.toHaveProperty("forceApproval");
  });
  it("a raise that the change service carried out at once is counted as raised", async () => {
    s.plan.rows = [row("S1", raise)];
    s.proposeState = "executed";
    expect(await runGroups(NOW)).toMatchObject({ raised: 1, waiting: 0 });
  });
  it("one raise per group per day", async () => {
    s.plan.rows = [row("S1", raise)];
    s.recent = true;
    expect(await runGroups(NOW)).toMatchObject({ skipped: 1, waiting: 0 });
    expect(s.proposals).toEqual([]);
  });
  it("a press carries at most 40 and says how many are left; past its deadline it starts no new one", async () => {
    s.plan.rows = Array.from({ length: 45 }, (_, i) => row(`S${i}`, raise));
    const r = await runGroups(NOW);
    expect(r).toMatchObject({ waiting: 40, left: 5 });
    s.proposals = [];
    s.plan.rows = [row("T1", raise), row("T2", raise)];
    let t = 0;
    const late = await runGroups(NOW, () => (t += 30_000));
    expect(late.waiting + late.left).toBe(2);
    expect(late.left).toBeGreaterThanOrEqual(1);
  });
  it("a run row that cannot be written does not turn a made proposal into a failure", async () => {
    s.plan.rows = [row("S1", raise)];
    s.runFails = true;
    expect(await runGroups(NOW)).toMatchObject({ waiting: 1, skipped: 0 });
  });
  it("a proposal that cannot be made never stops the others", async () => {
    s.plan.rows = [row("S1", raise), row("S2", raise)];
    s.proposeFails = true;
    expect(await runGroups(NOW)).toMatchObject({ skipped: 2 });
  });
  it("a revert and a stop go the night round's way: as decisions through the pause gate (a budget back, a request to the owner), the stop saying a new group is made by hand", async () => {
    s.plan.rows = [row("S1", revert), row("S2", stop, { liveSetsInCampaign: 1 }), row("S3", { action: "hold", why: "x" }), row("S4", { action: "wait", why: "y" })];
    s.actResult = { changes: 1, skipped: 0, requests: 1, alarms: 0 };
    const r = await runGroups(NOW);
    expect(s.acted.map((d) => [d.rule, d.targetId, d.action])).toEqual([["group_revert", "S1", "reduce"], ["group_stop", "S2", "pause"]]);
    expect(s.acted[0]).toMatchObject({ newBudget: 100, level: "adset", accountMetaId: "act_1" });
    expect(s.acted[1]).toMatchObject({ scope: "campaign" });
    expect(s.acted[1]!.sentence).toMatch(/يدوي/);
    expect(r).toMatchObject({ reverted: 1, stopRequests: 1 });
    expect(s.proposals).toEqual([]);
  });
  it("a stop the night round (or the group rules) already asked about today is not asked again under another name; a revert still goes", async () => {
    s.plan.rows = [row("S1", revert), row("S2", stop)];
    s.stopped = ["S2"];
    const r = await runGroups(NOW);
    expect(s.acted.map((d) => d.targetId)).toEqual(["S1"]);
    expect(r.skipped).toBe(1);
  });
  it("a revert the night round (or an earlier press) already asked about in 48 hours is not asked again; a stop of the same group still goes", async () => {
    s.plan.rows = [row("S1", revert), row("S2", revert), row("S3", stop)];
    s.reverted = ["S1"];
    const r = await runGroups(NOW);
    expect(s.acted.map((d) => d.targetId)).toEqual(["S2", "S3"]);
    expect(r.skipped).toBe(1);
  });
  it("the cuts and stops of one press are at most 15; the rest are counted as left", async () => {
    s.plan.rows = Array.from({ length: 20 }, (_, i) => row(`R${i}`, revert));
    const r = await runGroups(NOW);
    expect(s.acted).toHaveLength(15);
    expect(r.left).toBe(5);
  });
  it("a stop of one of several groups is scoped as an ad group (not the whole campaign)", async () => {
    s.plan.rows = [row("S2", stop, { liveSetsInCampaign: 3 })];
    await runGroups(NOW);
    expect(s.acted[0]).toMatchObject({ scope: "adset" });
  });
  it("hold and wait propose nothing at all", async () => {
    s.plan.rows = [row("S3", { action: "hold", why: "x" }), row("S4", { action: "wait", why: "y" })];
    const r = await runGroups(NOW);
    expect(r).toMatchObject({ raised: 0, waiting: 0, reverted: 0, stopRequests: 0 });
    expect(s.proposals).toEqual([]);
    expect(s.acted).toEqual([]);
  });
});

describe("POST /api/groups/propose", () => {
  it("owner only, demo refused", async () => {
    s.owner = false;
    expect((await POST()).status).toBe(403);
    s.owner = true;
    s.demo = true;
    expect((await POST()).status).toBe(409);
    expect(s.proposals).toEqual([]);
  });
  it("answers the counts and writes one audit row of counts only", async () => {
    s.plan.rows = [row("S1", raise)];
    const r = await POST();
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, judged: 1, waiting: 1 });
    expect(s.audits).toEqual([{ action: "groups.propose", after: { judged: 1, raised: 0, waiting: 1, reverted: 0, stopRequests: 0, skipped: 0, left: 0, replaced: 0, replacedTrial: 0 } }]);
  });
});

describe("the owner's press is the only trigger", () => {
  it("only the press and the owner's own switch («شغّلها كمان بجولة الليل», off by default) run the group proposals", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const callers: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e.name) && /runGroups/.test(readFileSync(p, "utf8"))) callers.push(p);
      }
    };
    walk("src");
    // B7e (D325): the night round may call it, but only behind the owner's switch `group.round` (default false; see tests/group-round-switch.test.ts)
    expect(callers.sort()).toEqual(["src/app/api/groups/propose/route.ts", "src/jobs/group-run.ts", "src/jobs/night-round.ts"]);
    const night = readFileSync("src/jobs/night-round.ts", "utf8");
    expect(night).toMatch(/getSetting\("group\.round"\)\) !== true\) return null/);
    expect(readFileSync("src/server/settings.ts", "utf8")).toMatch(/"group\.round": false as boolean/);
  });
});

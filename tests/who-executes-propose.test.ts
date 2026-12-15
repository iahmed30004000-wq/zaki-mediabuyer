/**
 * Step 12 · «مين بينفّذ» — the owner's choice per kind of action, read where a change is proposed (src/server/changes.ts).
 * Same in-memory double as propose-human-safety-level0.test.ts; the stored choices are a variable here.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({
  sets: new Map<string, Record<string, unknown>>(),
  attempts: [] as string[],
  failOn: new Set<string>(),
  n: 0,
  level: 1,
  campaigns: [] as Record<string, unknown>[],
  mode: "dry_run" as "dry_run" | "live",
  restricted: false,
  choices: {} as Record<string, unknown>,
}));

vi.mock("@/server/db", () => {
  const find = (id: string, include?: { items?: boolean }) => {
    const r = s.sets.get(id);
    if (!r) throw new Error("not found");
    return { ...r, ...(include?.items ? {} : { items: undefined }) };
  };
  return {
    db: {
      changeSet: {
        create: async ({ data }: { data: Record<string, unknown> & { items?: { create: Record<string, unknown>[] } } }) => {
          const id = `cs${++s.n}`;
          const { items, ...rest } = data;
          const row = { id, error: null, simulation: null, ...rest, items: (items?.create ?? []).map((i, k) => ({ id: `${id}-i${k}`, apiResponse: null, verifyResult: null, ...i })) };
          s.sets.set(id, row);
          return { ...row, items: undefined };
        },
        findMany: async () => [],
        findUniqueOrThrow: async ({ where, include }: { where: { id: string }; include?: { items?: boolean } }) => find(where.id, include),
        updateMany: async ({ where, data }: { where: { id: string; state?: string }; data: Record<string, unknown> }) => {
          const r = s.sets.get(where.id);
          if (!r || (where.state !== undefined && r.state !== where.state)) return { count: 0 };
          Object.assign(r, data);
          return { count: 1 };
        },
      },
      changeItem: {
        update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          for (const r of s.sets.values()) for (const i of r.items as Record<string, unknown>[]) if (i.id === where.id) Object.assign(i, data);
          return {};
        },
        findMany: async () => [],
      },
      insightDaily: { aggregate: async () => ({ _sum: { spend: 0 } }) },
      adAccount: { findUnique: async () => ({ autonomyLevel: s.level, dailyCap: 100, campaigns: [] }) },
      metaConnection: { findFirst: async () => null },
      ruleRun: { findFirst: async () => null },
      freeze: { create: async () => ({}) },
      experiment: { updateMany: async () => ({ count: 0 }), findFirst: async () => null },
      killSwitchEvent: { create: async () => ({}) },
      campaign: { findMany: async () => s.campaigns },
    },
  };
});
vi.mock("@/server/who-executes", () => ({ loadChoices: async () => s.choices }));
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/jobs/account-safety", () => ({ accountRestricted: async () => s.restricted }));
vi.mock("@/jobs/meta-sync", () => ({ metaToken: async () => null }));
vi.mock("@/meta/write", () => ({
  writeMode: () => s.mode,
  applyItem: async (item: { objectId: string }) => {
    s.attempts.push(item.objectId);
    if (s.failOn.has(item.objectId)) throw new Error(`الحملة ${item.objectId} محذوفة على ميتا`);
    return { verified: true, response: { ok: true }, readBack: {} };
  },
}));

import { propose, type Proposal } from "@/server/changes";

const pause = (id: string) => ({ op: "pause" as const, objectType: "campaign" as const, objectId: id, before: { status: "ACTIVE" }, after: { status: "PAUSED" } });
const resume = (id: string) => ({ op: "resume" as const, objectType: "campaign" as const, objectId: id, before: { status: "PAUSED" }, after: { status: "ACTIVE", dailyBudget: 10 } });
const ask = (p: Partial<Proposal> & Pick<Proposal, "kind" | "items" | "source">) => propose({ reasonCode: "S01", sentence: "اقتراح", accountMetaId: "act_1", ...p }, { type: "user", id: "u-owner" });

beforeEach(() => {
  s.sets.clear();
  s.attempts.length = 0;
  s.failOn.clear();
  s.n = 0;
  s.level = 1;
  s.campaigns = [];
  s.mode = "dry_run";
  s.restricted = false;
  s.choices = {};
});

describe("who executes: the choice is read where a change is proposed", () => {
  it("no choice: today's answer — a rule's «resume» on a level-1 account waits for approval", async () => {
    const cs = await ask({ source: "rule", kind: "resume", items: [resume("c1")] });
    expect(cs.state).toBe("pending_approval");
    expect(s.attempts).toEqual([]);
  });

  it("«لحاله»: the site's own rule runs it after the trial passes, and the log says it was the owner's choice", async () => {
    s.choices = { resume: { mode: "own" } };
    const cs = await ask({ source: "rule", kind: "resume", items: [resume("c1")] });
    expect(cs.state).toBe("executed");
    expect(cs.approvedBy).toBe("choice-own");
    expect(s.attempts).toEqual(["c1"]);
  });

  it("«لحاله» never means an agent, a person's click or Telegram: those still wait", async () => {
    s.choices = { resume: { mode: "own" } };
    for (const [i, source] of (["agent", "user", "telegram", "kill_switch"] as const).entries()) {
      const cs = await ask({ source, kind: "resume", items: [resume(`c${i}`)] });
      expect(cs.state, source).not.toBe("executed");
    }
    expect(s.attempts).toEqual([]);
  });

  it("«بيقترح» on a budget cut: a rule's cut waits for a person instead of running; a person's own stop still goes through at once", async () => {
    s.choices = { safety_reduce: { mode: "suggest" } };
    const rule = await ask({ source: "rule", kind: "safety_reduce", items: [pause("c1")] });
    expect(rule.state).toBe("pending_approval");
    const person = await ask({ source: "user", kind: "safety_reduce", items: [pause("c2")] });
    expect(person.state).toBe("executed");
    expect(s.attempts).toEqual(["c2"]);
  });

  it("«لحاله إلا…»: inside the limit it runs, above it it waits", async () => {
    s.choices = { resume: { mode: "own_except", maxItems: 1 } };
    const one = await ask({ source: "rule", kind: "resume", items: [resume("c1")] });
    expect(one.state).toBe("executed");
    const two = await ask({ source: "rule", kind: "resume", items: [resume("c2"), resume("c3")] });
    expect(two.state).toBe("pending_approval");
    expect(s.attempts).toEqual(["c1"]);
  });

  it("a level-0 account stays an advisor whatever the owner chose (his own «مستشار», a restricted account or an expired key)", async () => {
    s.choices = { resume: { mode: "own" }, raise_step: { mode: "own" } };
    s.level = 0;
    const own = await ask({ source: "rule", kind: "resume", items: [resume("c1")] });
    expect(own.state).toBe("simulated");
    s.level = 2;
    s.restricted = true;
    const restricted = await ask({ source: "rule", kind: "resume", items: [resume("c2")] });
    expect(restricted.state).toBe("simulated");
    expect(s.attempts).toEqual([]);
  });

  it("a locked kind keeps its answer even if a choice is somehow stored for it (a customer audience never runs by itself)", async () => {
    s.choices = { customer_audience: { mode: "own" }, safety_net: { mode: "own" }, above_cap: { mode: "own" }, connect_asset: { mode: "own" } };
    for (const kind of ["customer_audience", "safety_net", "above_cap", "connect_asset"] as const) {
      const cs = await ask({ source: "rule", kind, items: [resume(`c-${kind}`)] });
      expect(cs.state, kind).not.toBe("executed");
    }
    expect(s.attempts).toEqual([]);
  });

  it("«لحاله» still needs the trial to pass: a raise over the account's daily cap waits for a person", async () => {
    s.choices = { resume: { mode: "own" } };
    const big = { op: "resume" as const, objectType: "campaign" as const, objectId: "c-big", before: { status: "PAUSED" }, after: { status: "ACTIVE", dailyBudget: 5000 } };
    const cs = await ask({ source: "rule", kind: "resume", items: [big] });
    expect(cs.state).not.toBe("executed");
    expect(s.attempts).toEqual([]);
  });

  it("a widened budget step at level 2 and a widened new test follow the same rule: the site's rule runs it, an agent does not", async () => {
    s.level = 1;
    s.choices = { raise_step: { mode: "own" }, test_campaign: { mode: "own" }, new_ad: { mode: "own" } };
    for (const kind of ["raise_step", "test_campaign", "new_ad"] as const) {
      const rule = await ask({ source: "rule", kind, items: [resume(`r-${kind}`)] });
      expect(rule.state, `${kind} rule`).toBe("executed");
      const agent = await ask({ source: "agent", kind, items: [resume(`a-${kind}`)] });
      expect(agent.state, `${kind} agent`).not.toBe("executed");
    }
    expect(s.attempts).toEqual(["r-raise_step", "r-test_campaign", "r-new_ad"]);
  });

  it("a «بيقترح» on a raise at level 2 (where the table says «لحاله») waits for a person", async () => {
    s.level = 2;
    const today = await ask({ source: "rule", kind: "raise_step", items: [resume("t1")] });
    expect(today.state).toBe("executed");
    s.choices = { raise_step: { mode: "suggest" } };
    const asked = await ask({ source: "rule", kind: "raise_step", items: [resume("t2")] });
    expect(asked.state).toBe("pending_approval");
  });

  it("the stop of a losing ad is decided per account (step 13), not here: a stored choice for it changes nothing", async () => {
    s.choices = { safety_pause: { mode: "suggest" } };
    const rule = await ask({ source: "rule", kind: "safety_pause", items: [pause("c9")] });
    expect(rule.state).toBe("executed");
  });
});
